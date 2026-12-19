import AVFoundation
import Foundation

struct ProviderHeaderRule {
    let host: String
    let pathPrefix: String?
    let headers: [String: String]

    init(host: String, pathPrefix: String? = nil, headers: [String: String]) {
        self.host = host
        self.pathPrefix = pathPrefix
        self.headers = headers
    }
}

struct VelaLevel {
    let height: Int
    let bitrate: Int?
}

/**
 * Serves AVFoundation's media requests for Vela's custom `vela-https://` scheme.
 *
 * AVURLAsset only hands custom-scheme loads to its resource loader delegate, so
 * VelaPlayer maps every stream URL to that scheme before creating the asset.
 * This loader maps requests back to HTTPS, resolves per-host/path provider
 * headers (first match wins, mirroring Android's ProviderDataSource), rewrites
 * playlists so every nested absolute `https://` URL stays on the custom scheme,
 * and streams byte-range/segment/key payloads from URLSession.
 *
 * It never logs URLs, headers, tokens or playlist bodies. `defaultHeaders`
 * already includes the User-Agent chosen by the plugin; when a provider rule
 * matches, its headers replace the defaults but inherit that User-Agent (the
 * rule maps only carry Referer/Origin style headers, like Android's
 * DefaultHttpDataSource keeps its separate User-Agent field).
 */
final class VelaResourceLoader: NSObject, AVAssetResourceLoaderDelegate {
    static let scheme = "vela-https"

    /// Invoked on the main queue when a master playlist reveals its rungs.
    var onLevels: (([VelaLevel]) -> Void)?

    /// The serial queue AVFoundation should use for delegate callbacks.
    var delegateQueue: DispatchQueue { queue }

    private static let queueKey = DispatchSpecificKey<Bool>()
    private static let playlistFallbackContentType = "application/vnd.apple.mpegurl"

    private let queue = DispatchQueue(label: "app.vela.resource-loader")
    private let defaultHeaders: [String: String]
    private let rules: [ProviderHeaderRule]
    private let isHLS: Bool

    private var active: [ObjectIdentifier: ActiveLoading] = [:]
    private var playlistCache: [String: PlaylistEntry] = [:]
    private var lastReportedLevels: [VelaLevel] = []
    private var didCancelAll = false

    /// Playlist and key URLs discovered while parsing manifests. Everything
    /// else on an HLS asset is a media segment (or init segment) and is
    /// redirected to the loopback proxy: AVPlayer rejects data responses for
    /// those with error -12881.
    private var playlistURLs: Set<String> = []
    private var keyURLs: Set<String> = []
    private var seededInitialURL = false
    private var segmentProxy: VelaMediaProxyServer?
    private var proxyBaseURL: URL?

    init(defaultHeaders: [String: String], rules: [ProviderHeaderRule], isHLS: Bool = false) {
        let sanitizedDefaults = VelaResourceLoader.sanitizeHeaders(defaultHeaders)
        let sanitizedRules = rules.map { rule in
            ProviderHeaderRule(
                host: rule.host,
                pathPrefix: rule.pathPrefix,
                headers: VelaResourceLoader.sanitizeHeaders(rule.headers)
            )
        }
        self.defaultHeaders = sanitizedDefaults
        self.rules = sanitizedRules
        self.isHLS = isHLS
        super.init()
        queue.setSpecific(key: VelaResourceLoader.queueKey, value: true)
        if isHLS {
            let proxy = VelaMediaProxyServer(defaultHeaders: sanitizedDefaults, rules: sanitizedRules)
            if let baseURL = proxy.start() {
                self.segmentProxy = proxy
                self.proxyBaseURL = baseURL
            }
        }
        VelaDebugLog.log("loader init hls=\(isHLS) proxy=\(proxyBaseURL != nil)")
    }

    deinit {
        segmentProxy?.stop()
        for ctx in active.values {
            ctx.isCancelled = true
            ctx.isFinished = true
            ctx.task?.cancel()
        }
        active.removeAll()
        playlistCache.removeAll()
    }

    /// Cancels every in-flight fetch and clears the playlist cache. Safe to call
    /// from the main thread while the loader queue is active.
    func cancelAll() {
        let work = { [weak self] in
            guard let self = self else { return }
            self.didCancelAll = true
            self.onLevels = nil
            let contexts = Array(self.active.values)
            self.active.removeAll()
            self.playlistCache.removeAll()
            self.lastReportedLevels = []
            for ctx in contexts {
                ctx.isCancelled = true
                ctx.isFinished = true
                ctx.task?.cancel()
            }
            self.segmentProxy?.stop()
            self.segmentProxy = nil
            self.proxyBaseURL = nil
        }
        if DispatchQueue.getSpecific(key: VelaResourceLoader.queueKey) == true {
            work()
        } else {
            queue.sync(execute: work)
        }
    }

    // MARK: - AVAssetResourceLoaderDelegate

    func resourceLoader(
        _ resourceLoader: AVAssetResourceLoader,
        shouldWaitForLoadingOfRequestedResource loadingRequest: AVAssetResourceLoadingRequest
    ) -> Bool {
        queue.async { [weak self] in
            self?.start(loadingRequest)
        }
        return true
    }

    func resourceLoader(
        _ resourceLoader: AVAssetResourceLoader,
        didCancel loadingRequest: AVAssetResourceLoadingRequest
    ) {
        queue.async { [weak self] in
            self?.cancel(loadingRequest)
        }
    }

    // MARK: - Request lifecycle (all on `queue`)

    private func start(_ loadingRequest: AVAssetResourceLoadingRequest) {
        guard !didCancelAll else {
            loadingRequest.finishLoading(with: NSError(
                domain: NSURLErrorDomain,
                code: NSURLErrorCancelled,
                userInfo: [NSLocalizedDescriptionKey: "Loading cancelled"]
            ))
            return
        }
        guard let mapped = VelaResourceLoader.mapToHTTPS(loadingRequest.request.url) else {
            loadingRequest.finishLoading(with: VelaResourceLoader.error("Unsupported media URL"))
            return
        }
        if loadingRequest.dataRequest == nil && loadingRequest.contentInformationRequest == nil {
            loadingRequest.finishLoading()
            return
        }

        let urlString = mapped.absoluteString
        if isHLS, !seededInitialURL {
            // The stream URL can be extensionless and served with a generic
            // content type; the HLS format makes it the top-level playlist.
            seededInitialURL = true
            playlistURLs.insert(urlString)
        }

        let isPlaylist = mapped.pathExtension.lowercased() == "m3u8" || playlistURLs.contains(urlString)
        VelaDebugLog.log(
            "loader request playlist=\(isPlaylist) ext=\(mapped.pathExtension.lowercased()) knownPlaylist=\(playlistURLs.contains(urlString)) key=\(keyURLs.contains(urlString))"
        )
        if isPlaylist {
            if let cached = playlistCache[urlString] {
                VelaResourceLoader.fillAndRespond(entry: cached, to: loadingRequest)
                loadingRequest.finishLoading()
                return
            }
        } else if isHLS, !keyURLs.contains(urlString) {
            redirectToProxy(loadingRequest, upstream: mapped)
            return
        }

        let ctx = ActiveLoading(
            request: loadingRequest,
            url: mapped,
            isPlaylist: isPlaylist,
            rangeRequested: false
        )
        active[ObjectIdentifier(loadingRequest)] = ctx
        startTask(for: ctx)
    }

    /// HLS media segments must be loaded by AVFoundation itself. Hand it a 302
    /// to our loopback proxy, which re-applies the provider headers; serving
    /// segment bytes via the data request is rejected by AVPlayer.
    private func redirectToProxy(
        _ loadingRequest: AVAssetResourceLoadingRequest,
        upstream: URL
    ) {
        guard let base = proxyBaseURL,
              var components = URLComponents(url: base, resolvingAgainstBaseURL: false) else {
            VelaDebugLog.log("redirect unavailable")
            loadingRequest.finishLoading(
                with: VelaResourceLoader.error("Media proxy is unavailable")
            )
            return
        }
        components.path = "/segment"
        components.queryItems = [URLQueryItem(name: "u", value: upstream.absoluteString)]
        guard let redirectURL = components.url else {
            VelaDebugLog.log("redirect url build failed")
            loadingRequest.finishLoading(with: VelaResourceLoader.error("Could not build proxy URL"))
            return
        }

        VelaDebugLog.log("redirect segment port=\(base.port ?? 0)")
        loadingRequest.redirect = URLRequest(url: redirectURL)
        if let response = HTTPURLResponse(
            url: redirectURL,
            statusCode: 302,
            httpVersion: "HTTP/1.1",
            headerFields: ["Location": redirectURL.absoluteString]
        ) {
            loadingRequest.response = response
        }
        loadingRequest.finishLoading()
    }

    private func startTask(for ctx: ActiveLoading) {
        var requestHeaders = headers(for: ctx.url)
        if !ctx.isPlaylist, let range = VelaResourceLoader.rangeHeader(for: ctx.request.dataRequest) {
            requestHeaders["Range"] = range
            ctx.rangeRequested = true
        }
        var request = URLRequest(
            url: ctx.url,
            cachePolicy: .reloadIgnoringLocalCacheData,
            timeoutInterval: 30
        )
        request.httpMethod = "GET"
        request.httpShouldHandleCookies = false
        for (name, value) in requestHeaders {
            request.setValue(value, forHTTPHeaderField: name)
        }
        let task = VelaRequestTask(
            request: request,
            headers: requestHeaders,
            callbackQueue: queue,
            deliver: makeDeliver(for: ctx)
        )
        ctx.task = task
    }

    private func makeDeliver(for ctx: ActiveLoading) -> (VelaRequestTask.Event) -> Void {
        return { [weak self, weak ctx] event in
            guard let self = self, let ctx = ctx else { return }
            self.queue.async {
                self.handle(event, for: ctx)
            }
        }
    }

    private func handle(_ event: VelaRequestTask.Event, for ctx: ActiveLoading) {
        guard !ctx.isFinished, !ctx.isCancelled else { return }
        switch event {
        case .response(let response):
            handleResponse(response, for: ctx)
        case .data(let data):
            handleData(data, for: ctx)
        case .completed(let error):
            handleCompletion(error, for: ctx)
        }
    }

    private func handleResponse(_ response: HTTPURLResponse, for ctx: ActiveLoading) {
        let status = response.statusCode
        guard (200...299).contains(status) else {
            finish(ctx, error: VelaResourceLoader.error("HTTP status \(status)"))
            return
        }
        let mime = (response.mimeType ?? "").lowercased()
        let isPlaylistResponse = mime.contains("mpegurl")
        VelaDebugLog.log("loader response status=\(status) mime=\(mime) playlist=\(ctx.isPlaylist) range=\(ctx.rangeRequested)")
        if ctx.isPlaylist || isPlaylistResponse {
            if !ctx.isPlaylist && ctx.rangeRequested {
                // The URL did not look like a playlist, but the server returned one
                // after we asked for a byte range. Restart without a Range header so
                // the full body can be rewritten and parsed.
                restartAsPlaylist(ctx)
                return
            }
            ctx.isPlaylist = true
            playlistURLs.insert(ctx.url.absoluteString)
            ctx.playlistContentType = VelaResourceLoader.playlistContentType(from: response.mimeType)
            ctx.playlistBody = Data()
            return
        }
        if let info = ctx.request.contentInformationRequest {
            VelaResourceLoader.fillContentInformation(info, from: response)
        }
        guard let dataRequest = ctx.request.dataRequest else {
            finish(ctx)
            return
        }
        let requestedOffset = max(0, dataRequest.requestedOffset)
        let requestedLength = dataRequest.requestedLength
        let allToEnd = dataRequest.requestsAllDataToEndOfResource
        let bounded = !allToEnd && requestedLength > 0
        ctx.remaining = bounded ? Int64(requestedLength) : nil
        var bodyStart: Int64 = 0
        if status == 206 {
            if let contentRange = VelaResourceLoader.responseHeaderValue(response, name: "Content-Range"),
               let parsed = VelaResourceLoader.parseContentRange(contentRange) {
                bodyStart = parsed.start
            } else {
                bodyStart = ctx.rangeRequested ? requestedOffset : 0
            }
        }
        if bodyStart > requestedOffset {
            finish(ctx, error: VelaResourceLoader.error("Unexpected content range"))
            return
        }
        ctx.pendingSkip = requestedOffset - bodyStart
    }

    private func restartAsPlaylist(_ ctx: ActiveLoading) {
        let request = ctx.request
        let key = ObjectIdentifier(request)
        ctx.isFinished = true
        playlistURLs.insert(ctx.url.absoluteString)
        active.removeValue(forKey: key)
        ctx.task?.cancel()
        let replacement = ActiveLoading(
            request: request,
            url: ctx.url,
            isPlaylist: true,
            rangeRequested: false
        )
        active[key] = replacement
        startTask(for: replacement)
    }

    private func handleData(_ data: Data, for ctx: ActiveLoading) {
        if ctx.isPlaylist {
            ctx.playlistBody.append(data)
            return
        }
        guard let dataRequest = ctx.request.dataRequest, !data.isEmpty else { return }
        var chunk = data
        if ctx.pendingSkip > 0 {
            if Int64(chunk.count) <= ctx.pendingSkip {
                ctx.pendingSkip -= Int64(chunk.count)
                return
            }
            let dropCount = Int(ctx.pendingSkip)
            chunk = chunk.subdata(in: dropCount..<chunk.count)
            ctx.pendingSkip = 0
        }
        if let remaining = ctx.remaining {
            if remaining <= 0 {
                finish(ctx)
                return
            }
            let allowed = Int(remaining)
            if chunk.count > allowed {
                chunk = chunk.prefix(allowed)
            }
            let consumed = Int64(chunk.count)
            let nextRemaining = remaining - consumed
            ctx.remaining = nextRemaining
            if !chunk.isEmpty {
                dataRequest.respond(with: chunk)
            }
            if nextRemaining <= 0 {
                finish(ctx)
            }
            return
        }
        dataRequest.respond(with: chunk)
    }

    private func handleCompletion(_ error: Error?, for ctx: ActiveLoading) {
        if ctx.isPlaylist {
            if let error = error {
                finish(ctx, error: error)
                return
            }
            finalizePlaylist(ctx)
            return
        }
        if let error = error {
            finish(ctx, error: error)
        } else {
            finish(ctx)
        }
    }

    private func finalizePlaylist(_ ctx: ActiveLoading) {
        registerPlaylistResources(ctx.playlistBody, baseURL: ctx.url)
        playlistURLs.insert(ctx.url.absoluteString)
        let master = String(data: ctx.playlistBody, encoding: .utf8)?.contains("#EXT-X-STREAM-INF") ?? false
        VelaDebugLog.log(
            "playlist finalize bytes=\(ctx.playlistBody.count) master=\(master) playlists=\(playlistURLs.count) keys=\(keyURLs.count)"
        )
        let rewritten = VelaResourceLoader.rewritePlaylist(ctx.playlistBody)
        let contentType = ctx.playlistContentType ?? VelaResourceLoader.playlistFallbackContentType
        let entry = PlaylistEntry(data: rewritten, contentType: contentType)
        playlistCache[ctx.url.absoluteString] = entry
        reportLevelsIfMaster(rewritten)
        VelaResourceLoader.fillAndRespond(entry: entry, to: ctx.request)
        finish(ctx)
    }

    /// Records which URLs in a playlist are nested playlists or encryption
    /// keys. Everything else in an HLS manifest is a segment and takes the
    /// redirect path to the local proxy.
    private func registerPlaylistResources(_ data: Data, baseURL: URL) {
        guard let text = String(data: data, encoding: .utf8) else { return }
        let isMaster = text.contains("#EXT-X-STREAM-INF")
        for rawLine in text.components(separatedBy: .newlines) {
            let line = rawLine.trimmingCharacters(in: .whitespacesAndNewlines)
            if line.isEmpty { continue }

            if line.hasPrefix("#") {
                let upper = line.uppercased()
                let uris = VelaResourceLoader.extractURIs(line)
                guard !uris.isEmpty else { continue }
                for uri in uris {
                    guard let resolved = VelaResourceLoader.resolveHTTPS(uri, against: baseURL) else {
                        continue
                    }
                    if upper.hasPrefix("#EXT-X-KEY") || upper.hasPrefix("#EXT-X-SESSION-KEY") {
                        keyURLs.insert(resolved)
                    } else if upper.hasPrefix("#EXT-X-MEDIA")
                        || upper.hasPrefix("#EXT-X-I-FRAME-STREAM-INF")
                        || upper.hasPrefix("#EXT-X-RENDITION-REPORT")
                        || upper.hasPrefix("#EXT-X-IMAGE-STREAM-INF") {
                        playlistURLs.insert(resolved)
                    }
                }
                continue
            }

            guard isMaster,
                  let resolved = VelaResourceLoader.resolveHTTPS(line, against: baseURL) else {
                continue
            }
            playlistURLs.insert(resolved)
        }
    }

    private static func extractURIs(_ line: String) -> [String] {
        var results: [String] = []
        var searchStart = line.startIndex
        while searchStart < line.endIndex,
              let match = line.range(
                  of: "URI=\"",
                  options: [.caseInsensitive],
                  range: searchStart..<line.endIndex
              ) {
            let valueStart = match.upperBound
            guard let end = line[valueStart...].firstIndex(of: "\"") else { break }
            let value = String(line[valueStart..<end])
            if !value.isEmpty {
                results.append(value)
            }
            searchStart = line.index(after: end)
        }
        return results
    }

    private static func resolveHTTPS(_ raw: String, against baseURL: URL) -> String? {
        guard let url = URL(string: raw, relativeTo: baseURL)?.absoluteURL,
              url.scheme?.lowercased() == "https",
              let host = url.host,
              !host.isEmpty else {
            return nil
        }
        return url.absoluteString
    }

    private func reportLevelsIfMaster(_ data: Data) {
        guard let text = String(data: data, encoding: .utf8), text.contains("#EXT-X-STREAM-INF") else {
            return
        }
        let levels = VelaResourceLoader.parseMasterLevels(text)
        guard !levels.isEmpty else { return }
        if VelaResourceLoader.levelsEqual(levels, lastReportedLevels) { return }
        lastReportedLevels = levels
        let callback = onLevels
        DispatchQueue.main.async {
            callback?(levels)
        }
    }

    private func finish(_ ctx: ActiveLoading, error: Error? = nil) {
        guard !ctx.isFinished else { return }
        ctx.isFinished = true
        active.removeValue(forKey: ObjectIdentifier(ctx.request))
        if let error = error {
            ctx.request.finishLoading(with: error)
        } else {
            ctx.request.finishLoading()
        }
        ctx.task?.cancel()
    }

    private func cancel(_ loadingRequest: AVAssetResourceLoadingRequest) {
        let key = ObjectIdentifier(loadingRequest)
        guard let ctx = active.removeValue(forKey: key) else { return }
        ctx.isCancelled = true
        ctx.isFinished = true
        ctx.task?.cancel()
    }

    // MARK: - Headers

    private func headers(for url: URL) -> [String: String] {
        guard let host = url.host, !host.isEmpty else { return defaultHeaders }
        let lowerHost = host.lowercased()
        let path = url.path
        for rule in rules {
            let ruleHost = rule.host.lowercased()
            guard lowerHost == ruleHost || lowerHost.hasSuffix("." + ruleHost) else { continue }
            if let prefix = rule.pathPrefix, !path.hasPrefix(prefix) { continue }
            var selected = rule.headers
            if !VelaResourceLoader.containsHeader(selected, name: "User-Agent"),
               let userAgent = VelaResourceLoader.staticHeaderValue(defaultHeaders, name: "User-Agent") {
                selected["User-Agent"] = userAgent
            }
            return selected
        }
        return defaultHeaders
    }

    private static func sanitizeHeaders(_ headers: [String: String]) -> [String: String] {
        var result: [String: String] = [:]
        for (name, value) in headers {
            switch name.lowercased() {
            case "host", "connection", "content-length", "transfer-encoding", "upgrade", "range":
                continue
            default:
                result[name] = value
            }
        }
        return result
    }

    private static func containsHeader(_ headers: [String: String], name: String) -> Bool {
        for key in headers.keys where key.caseInsensitiveCompare(name) == .orderedSame {
            return true
        }
        return false
    }

    private static func staticHeaderValue(_ headers: [String: String], name: String) -> String? {
        for (key, value) in headers where key.caseInsensitiveCompare(name) == .orderedSame {
            return value
        }
        return nil
    }

    private static func responseHeaderValue(_ response: HTTPURLResponse, name: String) -> String? {
        for (key, value) in response.allHeaderFields {
            guard let keyString = key as? String, keyString.caseInsensitiveCompare(name) == .orderedSame else {
                continue
            }
            if let string = value as? String { return string }
            return "\(value)"
        }
        return nil
    }

    // MARK: - Response helpers

    private static func mapToHTTPS(_ url: URL?) -> URL? {
        guard let url = url,
              var components = URLComponents(url: url, resolvingAgainstBaseURL: false),
              components.scheme?.lowercased() == VelaResourceLoader.scheme,
              let host = components.host,
              !host.isEmpty else {
            return nil
        }
        components.scheme = "https"
        guard let mapped = components.url, mapped.scheme?.lowercased() == "https" else { return nil }
        return mapped
    }

    private static func rangeHeader(for dataRequest: AVAssetResourceLoadingDataRequest?) -> String? {
        guard let dataRequest = dataRequest else { return nil }
        let offset = max(0, dataRequest.requestedOffset)
        let length = dataRequest.requestedLength
        let allToEnd = dataRequest.requestsAllDataToEndOfResource
        if allToEnd || length <= 0 {
            return offset > 0 ? "bytes=\(offset)-" : nil
        }
        let (end, overflow) = offset.addingReportingOverflow(Int64(length) - 1)
        if overflow {
            return offset > 0 ? "bytes=\(offset)-" : nil
        }
        return "bytes=\(offset)-\(end)"
    }

    private static func fillContentInformation(
        _ info: AVAssetResourceLoadingContentInformationRequest,
        from response: HTTPURLResponse
    ) {
        if let mime = response.mimeType, !mime.isEmpty {
            info.contentType = mime
        } else {
            info.contentType = "application/octet-stream"
        }
        var totalLength: Int64 = 0
        var rangeSupported = false
        if let contentRange = responseHeaderValue(response, name: "Content-Range"),
           let parsed = parseContentRange(contentRange) {
            if let total = parsed.total, total > 0 {
                totalLength = total
            }
            rangeSupported = true
        }
        if response.statusCode == 206 {
            rangeSupported = true
        }
        if let acceptRanges = responseHeaderValue(response, name: "Accept-Ranges"),
           acceptRanges.lowercased().contains("bytes") {
            rangeSupported = true
        }
        if totalLength <= 0 && response.statusCode != 206 {
            let expected = response.expectedContentLength
            if expected > 0 {
                totalLength = expected
            }
        }
        if totalLength > 0 {
            info.contentLength = totalLength
        }
        info.isByteRangeAccessSupported = rangeSupported
    }

    private static func playlistContentType(from mime: String?) -> String {
        if let mime = mime, !mime.isEmpty, mime.lowercased().contains("mpegurl") {
            return mime
        }
        return playlistFallbackContentType
    }

    private static func fillAndRespond(entry: PlaylistEntry, to request: AVAssetResourceLoadingRequest) {
        if let info = request.contentInformationRequest {
            info.contentType = entry.contentType
            info.contentLength = Int64(entry.data.count)
            info.isByteRangeAccessSupported = true
        }
        guard let dataRequest = request.dataRequest else { return }
        let total = entry.data.count
        let requestedOffset = max(0, dataRequest.requestedOffset)
        guard requestedOffset < Int64(total) else { return }
        let start = Int(requestedOffset)
        let available = total - start
        let requestedLength = dataRequest.requestedLength
        let allToEnd = dataRequest.requestsAllDataToEndOfResource
        let length = (allToEnd || requestedLength <= 0) ? available : min(requestedLength, available)
        if length > 0 {
            dataRequest.respond(with: entry.data.subdata(in: start..<(start + length)))
        }
    }

    private static func parseContentRange(_ value: String) -> (start: Int64, total: Int64?)? {
        let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
        guard trimmed.lowercased().hasPrefix("bytes ") else { return nil }
        let rest = String(trimmed.dropFirst("bytes ".count))
        let parts = rest.split(separator: "/", maxSplits: 1, omittingEmptySubsequences: false)
        guard let rangePart = parts.first else { return nil }
        let bounds = String(rangePart).split(separator: "-", maxSplits: 1, omittingEmptySubsequences: false)
        guard let startPart = bounds.first,
              let start = Int64(String(startPart).trimmingCharacters(in: .whitespaces)) else {
            return nil
        }
        var total: Int64? = nil
        if parts.count > 1 {
            let totalPart = String(parts[1]).trimmingCharacters(in: .whitespaces)
            if totalPart != "*", let parsed = Int64(totalPart), parsed > 0 {
                total = parsed
            }
        }
        return (start, total)
    }

    // MARK: - Playlist rewriting and master parsing

    private static func rewritePlaylist(_ data: Data) -> Data {
        guard let text = String(data: data, encoding: .utf8) else { return data }
        let customPrefix = VelaResourceLoader.scheme + "://"
        let rewritten = text.replacingOccurrences(
            of: "https://",
            with: customPrefix,
            options: [.caseInsensitive]
        )
        return rewritten.data(using: .utf8) ?? data
    }

    static func parseMasterLevels(_ text: String) -> [VelaLevel] {
        var bestByHeight: [Int: Int] = [:]
        let prefix = "#EXT-X-STREAM-INF:"
        for rawLine in text.components(separatedBy: .newlines) {
            let line = rawLine.trimmingCharacters(in: .whitespacesAndNewlines)
            guard line.hasPrefix(prefix) else { continue }
            let attributes = parseAttributeList(String(line.dropFirst(prefix.count)))
            guard let resolution = attributes["RESOLUTION"] else { continue }
            let dimensions = resolution.lowercased().split(separator: "x")
            guard dimensions.count == 2,
                  let height = Int(String(dimensions[1]).trimmingCharacters(in: .whitespaces)),
                  height > 0 else {
                continue
            }
            var bitrate = 0
            if let bandwidth = attributes["BANDWIDTH"],
               let parsed = Int(bandwidth.trimmingCharacters(in: .whitespacesAndNewlines)) {
                bitrate = max(0, parsed)
            }
            if let existing = bestByHeight[height] {
                if bitrate > existing {
                    bestByHeight[height] = bitrate
                }
            } else {
                bestByHeight[height] = bitrate
            }
        }
        return bestByHeight.keys.sorted(by: >).map { height in
            let bitrate = bestByHeight[height] ?? 0
            return VelaLevel(height: height, bitrate: bitrate > 0 ? bitrate : nil)
        }
    }

    private static func parseAttributeList(_ text: String) -> [String: String] {
        var result: [String: String] = [:]
        var parts: [String] = []
        var current = ""
        var inQuotes = false
        for character in text {
            if character == "\"" {
                inQuotes.toggle()
                current.append(character)
            } else if character == "," && !inQuotes {
                parts.append(current)
                current = ""
            } else {
                current.append(character)
            }
        }
        parts.append(current)
        for part in parts {
            guard let equalsIndex = part.firstIndex(of: "=") else { continue }
            let key = String(part[..<equalsIndex])
                .trimmingCharacters(in: .whitespacesAndNewlines)
                .uppercased()
            let value = String(part[part.index(after: equalsIndex)...])
                .trimmingCharacters(in: .whitespacesAndNewlines)
            if !key.isEmpty {
                result[key] = value
            }
        }
        return result
    }

    private static func levelsEqual(_ lhs: [VelaLevel], _ rhs: [VelaLevel]) -> Bool {
        guard lhs.count == rhs.count else { return false }
        for (left, right) in zip(lhs, rhs) {
            if left.height != right.height || left.bitrate != right.bitrate {
                return false
            }
        }
        return true
    }

    private static func error(_ message: String) -> NSError {
        NSError(
            domain: "VelaResourceLoader",
            code: -1,
            userInfo: [NSLocalizedDescriptionKey: message]
        )
    }

    // MARK: - Per-request bookkeeping (touched only on `queue`)

    private final class ActiveLoading {
        let request: AVAssetResourceLoadingRequest
        let url: URL
        var isPlaylist: Bool
        var rangeRequested: Bool
        var isFinished = false
        var isCancelled = false
        var task: VelaRequestTask?
        var playlistBody = Data()
        var playlistContentType: String?
        var pendingSkip: Int64 = 0
        var remaining: Int64?

        init(
            request: AVAssetResourceLoadingRequest,
            url: URL,
            isPlaylist: Bool,
            rangeRequested: Bool
        ) {
            self.request = request
            self.url = url
            self.isPlaylist = isPlaylist
            self.rangeRequested = rangeRequested
        }
    }

    private struct PlaylistEntry {
        let data: Data
        let contentType: String
    }
}

/**
 * One URLSession data task per loading request, with its own delegate and queue
 * so state stays isolated. Events are delivered in order to the loader queue;
 * the URLSession is invalidated on completion/cancellation so the helper and
 * its delegate queue are released.
 */
private final class VelaRequestTask: NSObject, URLSessionDataDelegate {
    enum Event {
        case response(HTTPURLResponse)
        case data(Data)
        case completed(Error?)
    }

    private let callbackQueue: DispatchQueue
    private let deliver: (Event) -> Void
    private let headers: [String: String]
    private var session: URLSession?
    private var dataTask: URLSessionDataTask?

    init(
        request: URLRequest,
        headers: [String: String],
        callbackQueue: DispatchQueue,
        deliver: @escaping (Event) -> Void
    ) {
        self.callbackQueue = callbackQueue
        self.deliver = deliver
        self.headers = headers
        let queue = OperationQueue()
        queue.name = "app.vela.resource-loader.session"
        queue.maxConcurrentOperationCount = 1
        queue.qualityOfService = .userInitiated
        super.init()

        let configuration = URLSessionConfiguration.ephemeral
        configuration.timeoutIntervalForRequest = 30
        configuration.timeoutIntervalForResource = 300
        configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
        configuration.urlCache = nil
        configuration.httpCookieStorage = nil
        configuration.httpShouldSetCookies = false
        configuration.urlCredentialStorage = nil

        let session = URLSession(configuration: configuration, delegate: self, delegateQueue: queue)
        self.session = session
        let task = session.dataTask(with: request)
        self.dataTask = task
        task.resume()
    }

    func cancel() {
        dataTask?.cancel()
    }

    private func emit(_ event: Event) {
        let handler = deliver
        let targetQueue = callbackQueue
        targetQueue.async {
            handler(event)
        }
    }

    func urlSession(
        _ session: URLSession,
        dataTask: URLSessionDataTask,
        didReceive response: URLResponse,
        completionHandler: @escaping (URLSession.ResponseDisposition) -> Void
    ) {
        if let http = response as? HTTPURLResponse {
            emit(.response(http))
            completionHandler(.allow)
        } else {
            completionHandler(.cancel)
            emit(.completed(NSError(
                domain: "VelaResourceLoader",
                code: -2,
                userInfo: [NSLocalizedDescriptionKey: "Unexpected media response"]
            )))
        }
    }

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
        emit(.data(data))
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        session.finishTasksAndInvalidate()
        self.session = nil
        emit(.completed(error))
    }

    func urlSession(
        _ session: URLSession,
        task: URLSessionTask,
        willPerformHTTPRedirection response: HTTPURLResponse,
        newRequest request: URLRequest,
        completionHandler: @escaping (URLRequest?) -> Void
    ) {
        guard let url = request.url, url.scheme?.lowercased() == "https" else {
            completionHandler(nil)
            return
        }
        var redirected = request
        for (name, value) in headers {
            redirected.setValue(value, forHTTPHeaderField: name)
        }
        completionHandler(redirected)
    }
}
