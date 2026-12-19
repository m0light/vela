import Darwin
import Foundation

/// Append-only file log in the app's Documents directory, pulled from the
/// device with `pymobiledevice3 apps pull` while debugging. Never log URLs,
/// tokens, credentials or subtitle contents.
enum VelaDebugLog {
    private static let queue = DispatchQueue(label: "app.vela.debug-log")
    private static let fileURL: URL? = {
        guard let directory = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first else {
            return nil
        }
        let url = directory.appendingPathComponent("vela-debug.log")
        if !FileManager.default.fileExists(atPath: url.path) {
            FileManager.default.createFile(atPath: url.path, contents: nil)
        }
        return url
    }()

    static func log(_ message: String) {
        NSLog("VELA %@", message)
        queue.async {
            guard let url = fileURL else { return }
            let line = "\(Date().timeIntervalSince1970) \(message)\n"
            guard let data = line.data(using: .utf8),
                  let handle = try? FileHandle(forWritingTo: url) else {
                return
            }
            defer { try? handle.close() }
            _ = try? handle.seekToEnd()
            try? handle.write(contentsOf: data)
        }
    }
}

/**
 * Loopback HTTP server that applies Vela's provider headers to media segments.
 *
 * AVPlayer rejects `respond(with:)` data for HLS media segments: the only
 * accepted response to a resource-loader request for a `.ts`/`.m4s` segment is
 * an HTTP redirect. VelaResourceLoader therefore redirects segment requests to
 * this server, which fetches the upstream HTTPS URL with the same per-host /
 * path header rules as the loader and returns the bytes (including Range /
 * 206 responses) to AVPlayer.
 *
 * Listens on 127.0.0.1 with an ephemeral port only; not reachable off-device.
 * Never logs URLs, headers or tokens.
 */
final class VelaMediaProxyServer {
    private let defaultHeaders: [String: String]
    private let rules: [ProviderHeaderRule]
    private let session: URLSession
    private let acceptQueue = DispatchQueue(label: "app.vela.media-proxy.accept")
    private let workQueue = DispatchQueue(label: "app.vela.media-proxy.connections", attributes: .concurrent)
    private let lock = NSLock()
    private var readSource: DispatchSourceRead?
    private var boundPort: UInt16 = 0
    private var started = false

    init(defaultHeaders: [String: String], rules: [ProviderHeaderRule]) {
        self.defaultHeaders = defaultHeaders
        self.rules = rules
        let configuration = URLSessionConfiguration.ephemeral
        configuration.httpCookieStorage = nil
        configuration.httpShouldSetCookies = false
        configuration.httpCookieAcceptPolicy = .never
        configuration.urlCache = nil
        configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
        configuration.timeoutIntervalForRequest = 30
        configuration.timeoutIntervalForResource = 300
        self.session = URLSession(configuration: configuration)
    }

    deinit {
        stop()
    }

    /// Starts the loopback listener if needed and returns its base URL.
    func start() -> URL? {
        lock.lock()
        defer { lock.unlock() }
        if started, boundPort != 0 {
            return URL(string: "http://127.0.0.1:\(boundPort)")
        }

        let fd = socket(AF_INET, SOCK_STREAM, 0)
        guard fd >= 0 else {
            VelaDebugLog.log("proxy start failed stage=socket")
            return nil
        }

        var reuse: Int32 = 1
        setsockopt(fd, SOL_SOCKET, SO_REUSEADDR, &reuse, socklen_t(MemoryLayout<Int32>.size))

        var address = sockaddr_in()
        address.sin_len = UInt8(MemoryLayout<sockaddr_in>.size)
        address.sin_family = sa_family_t(AF_INET)
        address.sin_port = 0
        address.sin_addr = in_addr(s_addr: inet_addr("127.0.0.1"))

        let bound = withUnsafePointer(to: &address) { pointer in
            pointer.withMemoryRebound(to: sockaddr.self, capacity: 1) { raw in
                bind(fd, raw, socklen_t(MemoryLayout<sockaddr_in>.size))
            }
        }
        guard bound == 0, listen(fd, 64) == 0 else {
            VelaDebugLog.log("proxy start failed stage=bind-listen errno=\(errno)")
            close(fd)
            return nil
        }

        let flags = fcntl(fd, F_GETFL, 0)
        if flags >= 0 {
            _ = fcntl(fd, F_SETFL, flags | O_NONBLOCK)
        }

        var local = sockaddr_in()
        var length = socklen_t(MemoryLayout<sockaddr_in>.size)
        let named = withUnsafeMutablePointer(to: &local) { pointer in
            pointer.withMemoryRebound(to: sockaddr.self, capacity: 1) { raw in
                getsockname(fd, raw, &length)
            }
        }
        guard named == 0 else {
            VelaDebugLog.log("proxy start failed stage=getsockname errno=\(errno)")
            close(fd)
            return nil
        }
        let port = UInt16(bigEndian: local.sin_port)
        guard port != 0 else {
            close(fd)
            return nil
        }

        let source = DispatchSource.makeReadSource(fileDescriptor: fd, queue: acceptQueue)
        source.setEventHandler { [weak self] in
            self?.acceptPending(fd)
        }
        source.setCancelHandler {
            close(fd)
        }
        source.resume()

        readSource = source
        boundPort = port
        started = true
        VelaDebugLog.log("proxy start ok port=\(port)")
        return URL(string: "http://127.0.0.1:\(port)")
    }

    func stop() {
        lock.lock()
        let source = readSource
        readSource = nil
        boundPort = 0
        started = false
        lock.unlock()
        source?.cancel()
        session.invalidateAndCancel()
    }

    // MARK: - Listener

    private func acceptPending(_ fd: Int32) {
        while true {
            var address = sockaddr_in()
            var length = socklen_t(MemoryLayout<sockaddr_in>.size)
            let client = withUnsafeMutablePointer(to: &address) { pointer in
                pointer.withMemoryRebound(to: sockaddr.self, capacity: 1) { raw in
                    accept(fd, raw, &length)
                }
            }
            if client < 0 {
                if errno == EINTR { continue }
                if errno != EAGAIN && errno != EWOULDBLOCK {
                    VelaDebugLog.log("proxy accept error errno=\(errno)")
                }
                return
            }

            // Accepted sockets can inherit the listener's O_NONBLOCK flag; clear
            // it so the request read blocks until AVPlayer sends its headers.
            let clientFlags = fcntl(client, F_GETFL, 0)
            if clientFlags >= 0 {
                _ = fcntl(client, F_SETFL, clientFlags & ~O_NONBLOCK)
            }

            var noSignal: Int32 = 1
            setsockopt(client, SOL_SOCKET, SO_NOSIGPIPE, &noSignal, socklen_t(MemoryLayout<Int32>.size))
            var receiveTimeout = timeval(tv_sec: 10, tv_usec: 0)
            setsockopt(client, SOL_SOCKET, SO_RCVTIMEO, &receiveTimeout, socklen_t(MemoryLayout<timeval>.size))
            var sendTimeout = timeval(tv_sec: 15, tv_usec: 0)
            setsockopt(client, SOL_SOCKET, SO_SNDTIMEO, &sendTimeout, socklen_t(MemoryLayout<timeval>.size))

            workQueue.async { [weak self] in
                self?.serve(client)
            }
        }
    }

    // MARK: - Request handling

    private struct ProxyRequest {
        let method: String
        let target: String
        let headers: [String: String]
    }

    private func serve(_ client: Int32) {
        defer { close(client) }

        guard let request = readRequest(client) else {
            VelaDebugLog.log("proxy read failed")
            writeResponse(client, status: 400, headers: [:], body: Data())
            return
        }
        guard (request.method == "GET" || request.method == "HEAD"),
              let upstream = upstreamURL(from: request.target) else {
            VelaDebugLog.log("proxy bad request method=\(request.method) targetLen=\(request.target.count)")
            writeResponse(client, status: 400, headers: [:], body: Data())
            return
        }
        VelaDebugLog.log("proxy fetch range=\(request.headers["range"] != nil)")

        var headers = headers(for: upstream)
        if let range = request.headers["range"] {
            headers["Range"] = range
        }

        var urlRequest = URLRequest(
            url: upstream,
            cachePolicy: .reloadIgnoringLocalCacheData,
            timeoutInterval: 30
        )
        urlRequest.httpMethod = request.method
        for (name, value) in headers {
            urlRequest.setValue(value, forHTTPHeaderField: name)
        }

        let semaphore = DispatchSemaphore(value: 0)
        let result = ProxyOutcome()
        let task = session.dataTask(with: urlRequest) { data, response, error in
            if let error = error {
                result.set(error: error)
            } else if let http = response as? HTTPURLResponse {
                result.set(data: data ?? Data(), response: http)
            } else {
                result.set(error: NSError(domain: "VelaMediaProxy", code: -1))
            }
            semaphore.signal()
        }
        task.resume()

        if semaphore.wait(timeout: .now() + 35) == .timedOut {
            task.cancel()
            VelaDebugLog.log("proxy upstream timeout")
            writeResponse(client, status: 504, headers: [:], body: Data())
            return
        }

        guard let outcome = result.value() else {
            VelaDebugLog.log("proxy upstream failed code=\(result.errorCode() ?? 0)")
            writeResponse(client, status: 502, headers: [:], body: Data())
            return
        }
        let (data, http) = outcome

        let rangeUsed = request.headers["range"] != nil
        VelaDebugLog.log("proxy upstream status=\(http.statusCode) bytes=\(data.count) range=\(rangeUsed)")

        var responseHeaders: [String: String] = [
            "Content-Type": http.value(forHTTPHeaderField: "Content-Type") ?? "application/octet-stream"
        ]
        if let contentRange = http.value(forHTTPHeaderField: "Content-Range") {
            responseHeaders["Content-Range"] = contentRange
        }
        if let acceptRanges = http.value(forHTTPHeaderField: "Accept-Ranges") {
            responseHeaders["Accept-Ranges"] = acceptRanges
        } else if http.statusCode == 206 {
            responseHeaders["Accept-Ranges"] = "bytes"
        }
        let body = request.method == "HEAD" ? Data() : data
        responseHeaders["Content-Length"] = "\(body.count)"
        writeResponse(client, status: http.statusCode, headers: responseHeaders, body: body)
    }

    private func readRequest(_ fd: Int32) -> ProxyRequest? {
        var data = Data()
        let terminator = Data("\r\n\r\n".utf8)
        var buffer = [UInt8](repeating: 0, count: 4096)

        while data.count < 32 * 1024 {
            let count = buffer.withUnsafeMutableBytes { raw in
                recv(fd, raw.baseAddress, raw.count, 0)
            }
            if count > 0 {
                data.append(contentsOf: buffer[0..<count])
                if data.range(of: terminator) != nil { break }
            } else if count == 0 {
                break
            } else if errno == EINTR || errno == EAGAIN || errno == EWOULDBLOCK {
                usleep(2000)
                continue
            } else {
                VelaDebugLog.log("proxy recv error errno=\(errno)")
                return nil
            }
        }

        guard let end = data.range(of: terminator)?.lowerBound else {
            VelaDebugLog.log("proxy read incomplete bytes=\(data.count)")
            return nil
        }
        let head = data.subdata(in: 0..<end)
        guard let text = String(data: head, encoding: .utf8) else { return nil }
        let lines = text.components(separatedBy: "\r\n")
        guard let first = lines.first else { return nil }
        let parts = first.split(separator: " ", maxSplits: 2, omittingEmptySubsequences: true)
        guard parts.count >= 2 else { return nil }

        var headers: [String: String] = [:]
        for line in lines.dropFirst() {
            guard let colon = line.firstIndex(of: ":") else { continue }
            let name = line[..<colon].trimmingCharacters(in: .whitespaces).lowercased()
            let value = line[line.index(after: colon)...].trimmingCharacters(in: .whitespaces)
            if !name.isEmpty {
                headers[name] = value
            }
        }
        return ProxyRequest(
            method: String(parts[0]).uppercased(),
            target: String(parts[1]),
            headers: headers
        )
    }

    /// `/segment?u=<percent-encoded https URL>` -> the upstream URL.
    private func upstreamURL(from target: String) -> URL? {
        guard target.hasPrefix("/segment?") || target.hasPrefix("/segment/?"),
              let dummy = URL(string: "http://127.0.0.1" + target),
              let components = URLComponents(url: dummy, resolvingAgainstBaseURL: false),
              let item = components.queryItems?.first(where: { $0.name == "u" }),
              let raw = item.value,
              let url = URL(string: raw),
              url.scheme?.lowercased() == "https",
              let host = url.host,
              !host.isEmpty else {
            return nil
        }
        return url
    }

    private func headers(for url: URL) -> [String: String] {
        guard let host = url.host, !host.isEmpty else { return defaultHeaders }
        let lowerHost = host.lowercased()
        let path = url.path
        for rule in rules {
            let ruleHost = rule.host.lowercased()
            guard lowerHost == ruleHost || lowerHost.hasSuffix("." + ruleHost) else { continue }
            if let prefix = rule.pathPrefix, !path.hasPrefix(prefix) { continue }
            var selected = rule.headers
            if !VelaMediaProxyServer.containsHeader(selected, name: "User-Agent"),
               let userAgent = VelaMediaProxyServer.headerValue(defaultHeaders, name: "User-Agent") {
                selected["User-Agent"] = userAgent
            }
            return selected
        }
        return defaultHeaders
    }

    private static func containsHeader(_ headers: [String: String], name: String) -> Bool {
        for key in headers.keys where key.caseInsensitiveCompare(name) == .orderedSame {
            return true
        }
        return false
    }

    private static func headerValue(_ headers: [String: String], name: String) -> String? {
        for (key, value) in headers where key.caseInsensitiveCompare(name) == .orderedSame {
            return value
        }
        return nil
    }

    private func writeResponse(_ fd: Int32, status: Int, headers: [String: String], body: Data) {
        var head = "HTTP/1.1 \(status) \(VelaMediaProxyServer.reason(status))\r\n"
        for (name, value) in headers {
            head += "\(name): \(value)\r\n"
        }
        head += "Connection: close\r\n\r\n"
        var payload = Data(head.utf8)
        payload.append(body)
        sendAll(fd, payload)
    }

    private func sendAll(_ fd: Int32, _ data: Data) {
        data.withUnsafeBytes { raw in
            guard let base = raw.bindMemory(to: UInt8.self).baseAddress else { return }
            var offset = 0
            while offset < data.count {
                let sent = send(fd, UnsafeRawPointer(base + offset), data.count - offset, 0)
                if sent > 0 {
                    offset += sent
                } else if sent < 0 && errno == EINTR {
                    continue
                } else {
                    break
                }
            }
        }
    }

    private static func reason(_ status: Int) -> String {
        switch status {
        case 200: return "OK"
        case 206: return "Partial Content"
        case 302: return "Found"
        case 400: return "Bad Request"
        case 404: return "Not Found"
        case 502: return "Bad Gateway"
        case 504: return "Gateway Timeout"
        default: return status < 400 ? "OK" : "Error"
        }
    }
}

/// Thread-safe holder for the URLSession completion result.
private final class ProxyOutcome {
    private let lock = NSLock()
    private var data: Data?
    private var response: HTTPURLResponse?
    private var failed = false
    private var failureCode: Int?

    func set(data: Data, response: HTTPURLResponse) {
        lock.lock()
        self.data = data
        self.response = response
        lock.unlock()
    }

    func set(error: Error) {
        lock.lock()
        failed = true
        failureCode = (error as NSError).code
        lock.unlock()
    }

    func errorCode() -> Int? {
        lock.lock()
        defer { lock.unlock() }
        return failureCode
    }

    func value() -> (Data, HTTPURLResponse)? {
        lock.lock()
        defer { lock.unlock() }
        guard !failed, let data = data, let response = response else { return nil }
        return (data, response)
    }
}
