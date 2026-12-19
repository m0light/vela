import Foundation
import UIKit
import Capacitor
import WebKit
import SQLite3
import Security

/// SQLite's `SQLITE_TRANSIENT` is a macro (`(sqlite3_destructor_type)-1`) that
/// Swift does not import. It tells SQLite to copy bound text immediately.
private let velaSQLiteTransient = unsafeBitCast(-1, to: sqlite3_destructor_type.self)

private let velaHttpMaxTextBytes = 12 * 1024 * 1024
private let velaHttpMaxBinaryBytes = 24 * 1024 * 1024

// MARK: - JS value coercion helpers

private func jsString(_ value: Any?) -> String? {
    guard let value = value, !(value is NSNull) else { return nil }
    return value as? String
}

private func jsBool(_ value: Any?) -> Bool? {
    guard let value = value, !(value is NSNull) else { return nil }
    if let number = value as? NSNumber { return number.boolValue }
    if let bool = value as? Bool { return bool }
    if let int = value as? Int { return int != 0 }
    if let double = value as? Double { return double != 0 }
    if let string = value as? String {
        switch string.lowercased() {
        case "true", "1", "yes", "on": return true
        case "false", "0", "no", "off": return false
        default: return nil
        }
    }
    return nil
}

private func jsDouble(_ value: Any?) -> Double? {
    guard let value = value, !(value is NSNull) else { return nil }
    if let number = value as? NSNumber { return number.doubleValue }
    if let double = value as? Double { return double }
    if let int = value as? Int { return Double(int) }
    if let int64 = value as? Int64 { return Double(int64) }
    if let string = value as? String { return Double(string) }
    return nil
}

private func jsInt(_ value: Any?) -> Int? {
    guard let value = value, !(value is NSNull) else { return nil }
    if let number = value as? NSNumber { return number.intValue }
    if let int = value as? Int { return int }
    if let int64 = value as? Int64 { return Int(truncatingIfNeeded: int64) }
    if let double = value as? Double { return double.isFinite ? Int(double) : nil }
    if let string = value as? String { return Int(string) }
    return nil
}

private func jsArray(_ value: Any?) -> [Any] {
    guard let value = value, !(value is NSNull) else { return [] }
    if let array = value as? [Any] { return array }
    if let array = value as? [JSValue] { return array.map { $0 as Any } }
    if let array = value as? NSArray { return array.map { $0 } }
    return []
}

private func jsDictionary(_ value: Any?) -> [String: Any] {
    guard let value = value, !(value is NSNull) else { return [:] }
    if let dictionary = value as? [String: Any] { return dictionary }
    if let dictionary = value as? [String: JSValue] {
        var result: [String: Any] = [:]
        for (key, item) in dictionary {
            result[key] = item
        }
        return result
    }
    if let dictionary = value as? NSDictionary {
        var result: [String: Any] = [:]
        for (key, item) in dictionary {
            if let stringKey = key as? String {
                result[stringKey] = item
            }
        }
        return result
    }
    return [:]
}

private func headerMap(_ value: Any?) -> [String: String] {
    var headers: [String: String] = [:]
    for (key, raw) in jsDictionary(value) {
        if let string = jsString(raw) {
            headers[key] = string
        }
    }
    return headers
}

private func providerHeaderRules(_ value: Any?) -> [ProviderHeaderRule] {
    var rules: [ProviderHeaderRule] = []
    for item in jsArray(value) {
        let rule = jsDictionary(item)
        guard let host = jsString(rule["host"]), !host.isEmpty else { continue }
        let pathPrefix = jsString(rule["pathPrefix"])
        let headers = headerMap(rule["headers"])
        rules.append(ProviderHeaderRule(host: host, pathPrefix: pathPrefix, headers: headers))
    }
    return rules
}

// MARK: - HTTP delegate

private enum VelaHttpOutcome {
    case success([String: Any])
    case failure(String)
}

/// One ephemeral URLSession delegate per bridge request. The delegate owns the
/// response state and settles the CAPPluginCall exactly once, from whichever
/// thread cancels or completes first.
private final class VelaHttpRequestDelegate: NSObject, URLSessionDataDelegate {
    private let call: CAPPluginCall
    private let followRedirects: Bool
    private let onFinish: (VelaHttpRequestDelegate) -> Void
    private let lock = NSLock()

    weak var session: URLSession?

    private var finished = false
    private var response: HTTPURLResponse?
    private var buffer = Data()
    private var textual = true
    private var byteLimit = velaHttpMaxTextBytes

    init(
        call: CAPPluginCall,
        followRedirects: Bool,
        onFinish: @escaping (VelaHttpRequestDelegate) -> Void
    ) {
        self.call = call
        self.followRedirects = followRedirects
        self.onFinish = onFinish
        super.init()
    }

    private static func isTextual(contentType: String) -> Bool {
        if contentType.isEmpty { return true }
        let lower = contentType.lowercased()
        return lower.hasPrefix("text/")
            || lower.contains("json")
            || lower.contains("xml")
            || lower.contains("javascript")
            || lower.contains("mpegurl")
    }

    func cancel() {
        finish(.failure("Request cancelled"))
    }

    private func finish(_ outcome: VelaHttpOutcome) {
        lock.lock()
        if finished {
            lock.unlock()
            return
        }
        finished = true
        lock.unlock()

        switch outcome {
        case .success(let payload):
            call.resolve(payload)
        case .failure(let message):
            call.reject(message)
        }

        session?.invalidateAndCancel()
        onFinish(self)
    }

    func urlSession(
        _ session: URLSession,
        dataTask: URLSessionDataTask,
        didReceive response: URLResponse,
        completionHandler: @escaping (URLSession.ResponseDisposition) -> Void
    ) {
        guard let http = response as? HTTPURLResponse else {
            completionHandler(.cancel)
            finish(.failure("Invalid response"))
            return
        }

        let contentType = http.value(forHTTPHeaderField: "Content-Type") ?? ""
        let isText = VelaHttpRequestDelegate.isTextual(contentType: contentType)
        let limit = isText ? velaHttpMaxTextBytes : velaHttpMaxBinaryBytes

        var declaredLength: Int64 = 0
        if let rawLength = http.value(forHTTPHeaderField: "Content-Length")?.trimmingCharacters(in: .whitespacesAndNewlines),
           let parsedLength = Int64(rawLength),
           parsedLength > 0 {
            declaredLength = parsedLength
        }
        let expectedLength = http.expectedContentLength
        if expectedLength > declaredLength {
            declaredLength = expectedLength
        }
        if declaredLength > Int64(limit) {
            completionHandler(.cancel)
            finish(.failure("Response is too large for the bridge"))
            return
        }

        lock.lock()
        if finished {
            lock.unlock()
            completionHandler(.cancel)
            return
        }
        self.response = http
        self.textual = isText
        self.byteLimit = limit
        lock.unlock()
        completionHandler(.allow)
    }

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
        lock.lock()
        if finished {
            lock.unlock()
            return
        }
        let limit = byteLimit
        if buffer.count + data.count > limit {
            lock.unlock()
            finish(.failure("Response is too large for the bridge"))
            dataTask.cancel()
            return
        }
        buffer.append(data)
        lock.unlock()
    }

    func urlSession(
        _ session: URLSession,
        task: URLSessionTask,
        willPerformHTTPRedirection response: HTTPURLResponse,
        newRequest request: URLRequest,
        completionHandler: @escaping (URLRequest?) -> Void
    ) {
        if followRedirects {
            completionHandler(request)
        } else {
            completionHandler(nil)
        }
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        if let error = error {
            if let urlError = error as? URLError, urlError.code == .cancelled {
                finish(.failure("Request cancelled"))
            } else {
                let message = error.localizedDescription
                finish(.failure(message.isEmpty ? "Network request failed" : message))
            }
            return
        }

        lock.lock()
        if finished {
            lock.unlock()
            return
        }
        guard let http = response else {
            lock.unlock()
            finish(.failure("Network request failed"))
            return
        }
        let data = buffer
        let isText = textual
        lock.unlock()

        let body: String
        let bodyEncoding: String
        if isText {
            body = String(decoding: data, as: UTF8.self)
            bodyEncoding = "utf8"
        } else {
            body = data.base64EncodedString()
            bodyEncoding = "base64"
        }

        var headers: [String: String] = [:]
        var keyByLowercase: [String: String] = [:]
        for (rawKey, rawValue) in http.allHeaderFields {
            let name = String(describing: rawKey)
            let value = String(describing: rawValue)
            let lower = name.lowercased()
            if let existingKey = keyByLowercase[lower], let existingValue = headers[existingKey] {
                headers[existingKey] = existingValue + ", " + value
            } else {
                keyByLowercase[lower] = name
                headers[name] = value
            }
        }

        let finalUrl = http.url?.absoluteString ?? task.originalRequest?.url?.absoluteString ?? ""
        let payload: [String: Any] = [
            "status": http.statusCode,
            "finalUrl": finalUrl,
            "body": body,
            "bodyEncoding": bodyEncoding,
            "headers": headers
        ]
        finish(.success(payload))
    }
}

private final class VelaInFlightHttpRequest {
    let delegate: VelaHttpRequestDelegate
    let session: URLSession
    let task: URLSessionDataTask

    init(delegate: VelaHttpRequestDelegate, session: URLSession, task: URLSessionDataTask) {
        self.delegate = delegate
        self.session = session
        self.task = task
    }
}

// MARK: - Plugin

/**
 * The privileged mobile seam for iOS. Mirrors the Kotlin VelaNativePlugin:
 * HTTPS-only bridge HTTP, SQLite in Application Support, Keychain-backed
 * secrets, AVPlayer forwarding, and the small set of app shell controls.
 * Provider header rules arrive already resolved from the renderer.
 */
@objc(VelaNativePlugin)
final class VelaNativePlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "VelaNativePlugin"
    let jsName = "VelaNative"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "httpRequest", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "httpCancel", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "playerOpen", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "playerClose", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "playerPlay", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "playerPause", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "playerSeek", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "playerSetVolume", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "playerSetRate", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "playerSetQuality", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "playerSetDisplayMode", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "playerSetAudio", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "playerSetSubtitle", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "playerSetPip", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "secretsGet", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "secretsSet", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "secretsDelete", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "dbOpen", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "dbExecute", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "dbQuery", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "appOpenExternal", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "appDataDir", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "appSetFullscreen", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "appSetOrientation", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "appCheckUpdate", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "appInfo", returnType: CAPPluginReturnPromise)
    ]

    private static let fallbackUserAgent = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148"
    private static let restrictedHTTPHeaders: Set<String> = [
        "host",
        "connection",
        "content-length",
        "transfer-encoding",
        "upgrade"
    ]
    private static let secretKeys: Set<String> = [
        "TmdbApiKey",
        "JellyfinToken",
        "OpenSubtitlesApiKey",
        "OpenSubtitlesUsername",
        "OpenSubtitlesPassword",
        "WyzieApiKey"
    ]
    private static let keychainService = "app.vela.mobile.secrets"

    // HTTP state
    private let httpLock = NSLock()
    private var httpRequests: [String: VelaInFlightHttpRequest] = [:]
    private var pendingHttpCancels: Set<String> = []

    // User-Agent cache
    private let userAgentLock = NSLock()
    private var cachedUserAgent: String? = nil

    // SQLite state, touched only on dbQueue (plus deinit once no block can run)
    private let dbQueue = DispatchQueue(label: "app.vela.mobile.db")
    private var database: OpaquePointer? = nil

    // Player, created and used on the main thread
    private var player: VelaPlayer? = nil

    // MARK: Lifecycle

    @objc override func load() {
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(handleDidEnterBackground(_:)),
            name: UIApplication.didEnterBackgroundNotification,
            object: nil
        )
        primeUserAgentCapture()
    }

    deinit {
        NotificationCenter.default.removeObserver(self)

        httpLock.lock()
        let inFlight = Array(httpRequests.values)
        httpRequests.removeAll()
        pendingHttpCancels.removeAll()
        httpLock.unlock()
        for entry in inFlight {
            entry.delegate.cancel()
            entry.task.cancel()
        }

        if let openDatabase = database {
            _ = sqlite3_close_v2(openDatabase)
            database = nil
        }

        if let activePlayer = player {
            if Thread.isMainThread {
                activePlayer.release()
            } else {
                DispatchQueue.main.async {
                    activePlayer.release()
                }
            }
        }
    }

    @objc private func handleDidEnterBackground(_ notification: Notification) {
        if Thread.isMainThread {
            player?.pauseIfPlaying()
        } else {
            DispatchQueue.main.async { [weak self] in
                self?.player?.pauseIfPlaying()
            }
        }
    }

    // MARK: User-Agent

    private func storeUserAgent(_ userAgent: String) {
        userAgentLock.lock()
        if cachedUserAgent == nil {
            cachedUserAgent = userAgent
        }
        userAgentLock.unlock()
    }

    private func primeUserAgentCapture() {
        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            self.userAgentLock.lock()
            let alreadyCaptured = self.cachedUserAgent != nil
            self.userAgentLock.unlock()
            if alreadyCaptured { return }
            guard let webView = self.bridge?.webView else { return }
            webView.evaluateJavaScript("navigator.userAgent") { [weak self] result, _ in
                guard let self = self else { return }
                if let userAgent = result as? String, !userAgent.isEmpty {
                    self.storeUserAgent(userAgent)
                }
            }
        }
    }

    private func resolveUserAgent(_ completion: @escaping (String) -> Void) {
        userAgentLock.lock()
        if let cached = cachedUserAgent {
            userAgentLock.unlock()
            completion(cached)
            return
        }
        userAgentLock.unlock()

        DispatchQueue.main.async { [weak self] in
            guard let self = self else {
                completion(VelaNativePlugin.fallbackUserAgent)
                return
            }
            self.userAgentLock.lock()
            if let cached = self.cachedUserAgent {
                self.userAgentLock.unlock()
                completion(cached)
                return
            }
            self.userAgentLock.unlock()

            guard let webView = self.bridge?.webView else {
                self.storeUserAgent(VelaNativePlugin.fallbackUserAgent)
                completion(VelaNativePlugin.fallbackUserAgent)
                return
            }

            webView.evaluateJavaScript("navigator.userAgent") { [weak self] result, _ in
                let resolved: String
                if let userAgent = result as? String, !userAgent.isEmpty {
                    resolved = userAgent
                } else {
                    resolved = VelaNativePlugin.fallbackUserAgent
                }
                self?.storeUserAgent(resolved)
                completion(resolved)
            }
        }
    }

    // MARK: HTTP

    @objc func httpRequest(_ call: CAPPluginCall) {
        let id = jsString(call.options["id"]) ?? UUID().uuidString
        guard let urlString = jsString(call.options["url"]), !urlString.isEmpty else {
            call.reject("A URL is required")
            return
        }
        guard urlString.hasPrefix("https://") else {
            call.reject("Only https URLs are allowed")
            return
        }

        let method = (jsString(call.options["method"]) ?? "GET").uppercased()
        let body = jsString(call.options["body"])
        let timeoutMs = jsDouble(call.options["timeoutMs"]) ?? 45000.0
        let followRedirects = jsBool(call.options["followRedirects"]) ?? true

        let suppliedHeaders = jsDictionary(call.options["headers"])
        var headers: [String: String] = [:]
        var hasUserAgent = false
        var hasContentType = false
        for (key, rawValue) in suppliedHeaders {
            guard let value = jsString(rawValue) else { continue }
            let lower = key.lowercased()
            // Drop hop-by-hop/restricted headers; URLSession owns transport framing.
            if VelaNativePlugin.restrictedHTTPHeaders.contains(lower) { continue }
            headers[key] = value
            if lower == "user-agent" { hasUserAgent = true }
            if lower == "content-type" { hasContentType = true }
        }

        if hasUserAgent {
            startHttpRequest(
                call: call,
                id: id,
                urlString: urlString,
                method: method,
                headers: headers,
                body: body,
                hasContentType: hasContentType,
                userAgent: nil,
                timeoutMs: timeoutMs,
                followRedirects: followRedirects
            )
        } else {
            resolveUserAgent { [weak self] userAgent in
                guard let self = self else {
                    call.reject("Plugin unavailable")
                    return
                }
                self.startHttpRequest(
                    call: call,
                    id: id,
                    urlString: urlString,
                    method: method,
                    headers: headers,
                    body: body,
                    hasContentType: hasContentType,
                    userAgent: userAgent,
                    timeoutMs: timeoutMs,
                    followRedirects: followRedirects
                )
            }
        }
    }

    private func startHttpRequest(
        call: CAPPluginCall,
        id: String,
        urlString: String,
        method: String,
        headers: [String: String],
        body: String?,
        hasContentType: Bool,
        userAgent: String?,
        timeoutMs: Double,
        followRedirects: Bool
    ) {
        guard let url = URL(string: urlString), url.scheme?.lowercased() == "https" else {
            call.reject("Invalid URL")
            return
        }

        var request = URLRequest(url: url)
        request.httpMethod = method
        for (key, value) in headers {
            request.setValue(value, forHTTPHeaderField: key)
        }
        if let userAgent = userAgent, !userAgent.isEmpty {
            request.setValue(userAgent, forHTTPHeaderField: "User-Agent")
        }
        let sendsBody = method != "GET" && method != "HEAD"
        if let body = body, sendsBody {
            request.httpBody = body.data(using: .utf8)
            if !hasContentType {
                request.setValue("application/json; charset=utf-8", forHTTPHeaderField: "Content-Type")
            }
        }

        let effectiveTimeoutMs = timeoutMs > 0 ? timeoutMs : 45000.0
        let timeoutSeconds = max(0.001, effectiveTimeoutMs / 1000.0)

        let configuration = URLSessionConfiguration.ephemeral
        configuration.httpCookieStorage = nil
        configuration.httpShouldSetCookies = false
        configuration.httpCookieAcceptPolicy = .never
        configuration.urlCache = nil
        configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
        configuration.timeoutIntervalForRequest = timeoutSeconds
        configuration.timeoutIntervalForResource = timeoutSeconds

        let delegate = VelaHttpRequestDelegate(call: call, followRedirects: followRedirects) { [weak self] finishedDelegate in
            self?.removeHttpRequest(id: id, delegate: finishedDelegate)
        }
        let session = URLSession(configuration: configuration, delegate: delegate, delegateQueue: nil)
        delegate.session = session
        let task = session.dataTask(with: request)
        let entry = VelaInFlightHttpRequest(delegate: delegate, session: session, task: task)

        httpLock.lock()
        let cancelledAlready = pendingHttpCancels.remove(id) != nil
        var replaced: VelaInFlightHttpRequest? = nil
        if !cancelledAlready {
            replaced = httpRequests.updateValue(entry, forKey: id)
        }
        httpLock.unlock()

        if cancelledAlready {
            entry.delegate.cancel()
            entry.task.cancel()
            session.invalidateAndCancel()
            return
        }
        if let replaced = replaced {
            replaced.delegate.cancel()
            replaced.task.cancel()
        }
        task.resume()
    }

    private func removeHttpRequest(id: String, delegate: VelaHttpRequestDelegate) {
        httpLock.lock()
        if let entry = httpRequests[id], entry.delegate === delegate {
            httpRequests.removeValue(forKey: id)
        }
        httpLock.unlock()
    }

    @objc func httpCancel(_ call: CAPPluginCall) {
        if let id = jsString(call.options["id"]), !id.isEmpty {
            httpLock.lock()
            let entry = httpRequests.removeValue(forKey: id)
            if entry == nil {
                if pendingHttpCancels.count > 64 {
                    pendingHttpCancels.removeAll()
                }
                pendingHttpCancels.insert(id)
            }
            httpLock.unlock()
            if let entry = entry {
                entry.delegate.cancel()
                entry.task.cancel()
            }
        }
        call.resolve()
    }

    // MARK: SQLite

    @objc func dbOpen(_ call: CAPPluginCall) {
        let name = jsString(call.options["name"]) ?? "vela.db"
        guard VelaNativePlugin.isValidDatabaseName(name) else {
            call.reject("Invalid database name")
            return
        }
        dbQueue.async {
            self.openDatabase(name: name, call: call)
        }
    }

    @objc func dbExecute(_ call: CAPPluginCall) {
        guard let sql = jsString(call.options["sql"]), !sql.isEmpty else {
            call.reject("SQL is required")
            return
        }
        let params = jsArray(call.options["params"])
        dbQueue.async {
            self.executeDatabaseStatement(sql: sql, params: params, call: call)
        }
    }

    @objc func dbQuery(_ call: CAPPluginCall) {
        guard let sql = jsString(call.options["sql"]), !sql.isEmpty else {
            call.reject("SQL is required")
            return
        }
        let params = jsArray(call.options["params"])
        dbQueue.async {
            self.queryDatabase(sql: sql, params: params, call: call)
        }
    }

    private static func isValidDatabaseName(_ name: String) -> Bool {
        guard !name.isEmpty else { return false }
        let allowed = CharacterSet(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_.-")
        return name.unicodeScalars.allSatisfy { allowed.contains($0) }
    }

    private static func isIntegralNumber(_ number: NSNumber) -> Bool {
        let type = String(cString: number.objCType)
        return type != "f" && type != "d"
    }

    private static func sqliteErrorMessage(_ db: OpaquePointer?, fallback: String) -> String {
        guard let db = db else { return fallback }
        let message = String(cString: sqlite3_errmsg(db))
        return message.isEmpty ? fallback : message
    }

    private func openDatabase(name: String, call: CAPPluginCall) {
        if let existing = database {
            _ = sqlite3_close_v2(existing)
            database = nil
        }

        let directory: URL
        do {
            directory = try FileManager.default.url(
                for: .applicationSupportDirectory,
                in: .userDomainMask,
                appropriateFor: nil,
                create: true
            )
        } catch {
            call.reject("Could not open the database: \(error.localizedDescription)")
            return
        }
        let path = directory.appendingPathComponent(name).path

        var handle: OpaquePointer?
        let flags = SQLITE_OPEN_READWRITE | SQLITE_OPEN_CREATE | SQLITE_OPEN_FULLMUTEX
        let openResult = path.withCString { sqlite3_open_v2($0, &handle, flags, nil) }
        guard openResult == SQLITE_OK, let opened = handle else {
            let message = VelaNativePlugin.sqliteErrorMessage(handle, fallback: "Could not open the database")
            if let handle = handle {
                _ = sqlite3_close_v2(handle)
            }
            call.reject(message)
            return
        }

        let foreignKeysResult = sqlite3_exec(opened, "PRAGMA foreign_keys = ON", nil, nil, nil)
        guard foreignKeysResult == SQLITE_OK else {
            let message = VelaNativePlugin.sqliteErrorMessage(opened, fallback: "Could not configure the database")
            _ = sqlite3_close_v2(opened)
            call.reject(message)
            return
        }

        let walResult = sqlite3_exec(opened, "PRAGMA journal_mode = WAL", nil, nil, nil)
        guard walResult == SQLITE_OK else {
            let message = VelaNativePlugin.sqliteErrorMessage(opened, fallback: "Could not configure the database")
            _ = sqlite3_close_v2(opened)
            call.reject(message)
            return
        }

        database = opened
        call.resolve()
    }

    private func bindParameters(_ statement: OpaquePointer, db: OpaquePointer, params: [Any]) -> String? {
        for (offset, raw) in params.enumerated() {
            let index = Int32(offset + 1)
            let result: Int32
            if raw is NSNull {
                result = sqlite3_bind_null(statement, index)
            } else if let string = raw as? String {
                result = string.withCString { sqlite3_bind_text(statement, index, $0, -1, velaSQLiteTransient) }
            } else if let number = raw as? NSNumber {
                if VelaNativePlugin.isIntegralNumber(number) {
                    result = sqlite3_bind_int64(statement, index, number.int64Value)
                } else {
                    result = sqlite3_bind_double(statement, index, number.doubleValue)
                }
            } else if let intValue = raw as? Int {
                result = sqlite3_bind_int64(statement, index, Int64(intValue))
            } else if let int64Value = raw as? Int64 {
                result = sqlite3_bind_int64(statement, index, int64Value)
            } else if let doubleValue = raw as? Double {
                result = sqlite3_bind_double(statement, index, doubleValue)
            } else if let floatValue = raw as? Float {
                result = sqlite3_bind_double(statement, index, Double(floatValue))
            } else if let boolValue = raw as? Bool {
                result = sqlite3_bind_int64(statement, index, boolValue ? 1 : 0)
            } else {
                let text = String(describing: raw)
                result = text.withCString { sqlite3_bind_text(statement, index, $0, -1, velaSQLiteTransient) }
            }
            if result != SQLITE_OK {
                return VelaNativePlugin.sqliteErrorMessage(db, fallback: "Database statement failed")
            }
        }
        return nil
    }

    private func executeDatabaseStatement(sql: String, params: [Any], call: CAPPluginCall) {
        guard let db = database else {
            call.reject("The database is not open")
            return
        }

        var statement: OpaquePointer?
        let prepareResult = sql.withCString { sqlite3_prepare_v2(db, $0, -1, &statement, nil) }
        guard prepareResult == SQLITE_OK, let prepared = statement else {
            if let statement = statement {
                _ = sqlite3_finalize(statement)
            }
            call.reject(VelaNativePlugin.sqliteErrorMessage(db, fallback: "Database statement failed"))
            return
        }
        defer { _ = sqlite3_finalize(prepared) }

        if let bindError = bindParameters(prepared, db: db, params: params) {
            call.reject(bindError)
            return
        }

        while true {
            let stepResult = sqlite3_step(prepared)
            if stepResult == SQLITE_ROW { continue }
            if stepResult == SQLITE_DONE { break }
            call.reject(VelaNativePlugin.sqliteErrorMessage(db, fallback: "Database statement failed"))
            return
        }

        let changes = Int(sqlite3_changes(db))
        let lastInsertId = sqlite3_last_insert_rowid(db)
        call.resolve([
            "changes": changes,
            "lastInsertId": NSNumber(value: lastInsertId)
        ])
    }

    private func queryDatabase(sql: String, params: [Any], call: CAPPluginCall) {
        guard let db = database else {
            call.reject("The database is not open")
            return
        }

        var statement: OpaquePointer?
        let prepareResult = sql.withCString { sqlite3_prepare_v2(db, $0, -1, &statement, nil) }
        guard prepareResult == SQLITE_OK, let prepared = statement else {
            if let statement = statement {
                _ = sqlite3_finalize(statement)
            }
            call.reject(VelaNativePlugin.sqliteErrorMessage(db, fallback: "Database query failed"))
            return
        }
        defer { _ = sqlite3_finalize(prepared) }

        if let bindError = bindParameters(prepared, db: db, params: params) {
            call.reject(bindError)
            return
        }

        let columnCount = Int(sqlite3_column_count(prepared))
        var rows: [[String: Any]] = []

        while true {
            let stepResult = sqlite3_step(prepared)
            if stepResult == SQLITE_ROW {
                var row: [String: Any] = [:]
                for column in 0..<columnCount {
                    let columnIndex = Int32(column)
                    let name: String
                    if let namePointer = sqlite3_column_name(prepared, columnIndex) {
                        name = String(cString: namePointer)
                    } else {
                        name = "column_\(column)"
                    }
                    switch sqlite3_column_type(prepared, columnIndex) {
                    case SQLITE_INTEGER:
                        row[name] = NSNumber(value: sqlite3_column_int64(prepared, columnIndex))
                    case SQLITE_FLOAT:
                        row[name] = sqlite3_column_double(prepared, columnIndex)
                    case SQLITE_TEXT:
                        if let textPointer = sqlite3_column_text(prepared, columnIndex) {
                            let length = Int(sqlite3_column_bytes(prepared, columnIndex))
                            let buffer = UnsafeBufferPointer(start: textPointer, count: length)
                            row[name] = String(decoding: buffer, as: UTF8.self)
                        } else {
                            row[name] = ""
                        }
                    case SQLITE_BLOB:
                        if let blobPointer = sqlite3_column_blob(prepared, columnIndex) {
                            let length = Int(sqlite3_column_bytes(prepared, columnIndex))
                            let data = Data(bytes: blobPointer, count: length)
                            row[name] = data.base64EncodedString()
                        } else {
                            row[name] = ""
                        }
                    default:
                        row[name] = NSNull()
                    }
                }
                rows.append(row)
                continue
            }
            if stepResult == SQLITE_DONE { break }
            call.reject(VelaNativePlugin.sqliteErrorMessage(db, fallback: "Database query failed"))
            return
        }

        call.resolve(["rows": rows])
    }

    // MARK: Secrets (Keychain)

    private func allowedSecretKey(_ call: CAPPluginCall) -> String? {
        guard let key = jsString(call.options["key"]), VelaNativePlugin.secretKeys.contains(key) else {
            call.reject("Unknown secret key")
            return nil
        }
        return key
    }

    private func keychainQuery(key: String) -> [String: Any] {
        return [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: VelaNativePlugin.keychainService,
            kSecAttrAccount as String: key
        ]
    }

    @objc func secretsGet(_ call: CAPPluginCall) {
        guard let key = allowedSecretKey(call) else { return }

        var query = keychainQuery(key: key)
        query[kSecReturnData as String] = kCFBooleanTrue
        query[kSecMatchLimit as String] = kSecMatchLimitOne

        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        if status == errSecItemNotFound {
            call.resolve([:])
            return
        }
        guard status == errSecSuccess, let rawItem = item, let data = rawItem as? Data,
              let value = String(data: data, encoding: .utf8) else {
            call.reject("Could not read the secret")
            return
        }
        call.resolve(["value": value])
    }

    @objc func secretsSet(_ call: CAPPluginCall) {
        guard let key = allowedSecretKey(call) else { return }
        guard let value = jsString(call.options["value"]) else {
            call.reject("A secret value is required")
            return
        }
        guard let data = value.data(using: .utf8) else {
            call.reject("Could not save the secret")
            return
        }

        let query = keychainQuery(key: key)
        let attributes: [String: Any] = [kSecValueData as String: data]
        var status = SecItemUpdate(query as CFDictionary, attributes as CFDictionary)
        if status == errSecItemNotFound {
            var addQuery = query
            addQuery[kSecValueData as String] = data
            addQuery[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
            status = SecItemAdd(addQuery as CFDictionary, nil)
        }
        guard status == errSecSuccess else {
            call.reject("Could not save the secret")
            return
        }
        call.resolve()
    }

    @objc func secretsDelete(_ call: CAPPluginCall) {
        guard let key = allowedSecretKey(call) else { return }
        let query = keychainQuery(key: key)
        let status = SecItemDelete(query as CFDictionary)
        if status == errSecSuccess || status == errSecItemNotFound {
            call.resolve()
            return
        }
        call.reject("Could not delete the secret")
    }

    // MARK: Player

    private func ensurePlayer() -> VelaPlayer? {
        if let existing = player { return existing }
        guard let viewController = bridge?.viewController as? VelaViewController,
              let webView = bridge?.webView else {
            return nil
        }
        let created = VelaPlayer(
            playerContainer: viewController.playerContainer,
            webView: webView,
            emit: { [weak self] event in
                self?.emitPlayerEvent(event)
            }
        )
        player = created
        return created
    }

    private func emitPlayerEvent(_ event: [String: Any]) {
        if Thread.isMainThread {
            notifyListeners("playerEvent", data: event)
        } else {
            DispatchQueue.main.async { [weak self] in
                self?.notifyListeners("playerEvent", data: event)
            }
        }
    }

    private func withPlayer(_ call: CAPPluginCall, _ action: @escaping (VelaPlayer) -> Void) {
        DispatchQueue.main.async { [weak self] in
            if let activePlayer = self?.player {
                action(activePlayer)
            }
            call.resolve()
        }
    }

    @objc func playerOpen(_ call: CAPPluginCall) {
        guard let stream = jsString(call.options["stream"]), stream.hasPrefix("https://") else {
            call.reject("Only https streams are allowed")
            return
        }

        let format = (jsString(call.options["format"]) ?? "hls").lowercased()
        let pathExtension = URL(string: stream)?.pathExtension.lowercased() ?? ""
        if format == "dash" || pathExtension == "mpd" {
            call.reject("AVPlayer cannot play DASH streams")
            return
        }

        let startAtSeconds = jsDouble(call.options["startAtSeconds"]) ?? 0.0
        let autoplay = jsBool(call.options["autoplay"]) ?? true
        let suppliedHeaders = headerMap(call.options["headers"])
        let headerRules = providerHeaderRules(call.options["headerRules"])

        // Media requests leave the WebView, so give them the same browser-like
        // User-Agent the HTTP bridge uses unless the caller supplied one.
        resolveUserAgent { [weak self] userAgent in
            guard let self = self else {
                call.reject("Player surface unavailable")
                return
            }
            var headers = suppliedHeaders
            let hasUserAgent = headers.keys.contains { $0.caseInsensitiveCompare("User-Agent") == .orderedSame }
            if !hasUserAgent {
                headers["User-Agent"] = userAgent
            }
            DispatchQueue.main.async { [weak self] in
                guard let self = self else {
                    call.reject("Player surface unavailable")
                    return
                }
                guard let engine = self.ensurePlayer() else {
                    call.reject("Player surface unavailable")
                    return
                }
                do {
                    try engine.open(
                        stream: stream,
                        format: format,
                        startAtSeconds: startAtSeconds,
                        autoplay: autoplay,
                        headers: headers,
                        headerRules: headerRules
                    )
                    call.resolve()
                } catch {
                    let message: String
                    if let localized = error as? LocalizedError,
                       let description = localized.errorDescription,
                       !description.isEmpty {
                        message = description
                    } else {
                        message = error.localizedDescription
                    }
                    call.reject(message.isEmpty ? "Could not open the stream" : message)
                }
            }
        }
    }

    @objc func playerClose(_ call: CAPPluginCall) {
        withPlayer(call) { $0.close() }
    }

    @objc func playerPlay(_ call: CAPPluginCall) {
        withPlayer(call) { $0.play() }
    }

    @objc func playerPause(_ call: CAPPluginCall) {
        withPlayer(call) { $0.pause() }
    }

    @objc func playerSeek(_ call: CAPPluginCall) {
        let seconds = jsDouble(call.options["seconds"]) ?? 0.0
        withPlayer(call) { $0.seek(to: seconds) }
    }

    @objc func playerSetVolume(_ call: CAPPluginCall) {
        let volume = jsDouble(call.options["volume"]) ?? 1.0
        let muted = jsBool(call.options["muted"]) ?? false
        withPlayer(call) { $0.setVolume(volume: volume, muted: muted) }
    }

    @objc func playerSetRate(_ call: CAPPluginCall) {
        let rate = jsDouble(call.options["rate"]) ?? 1.0
        withPlayer(call) { $0.setRate(rate) }
    }

    @objc func playerSetQuality(_ call: CAPPluginCall) {
        let height = jsInt(call.options["height"])
        withPlayer(call) { $0.setQuality(height: height) }
    }

    @objc func playerSetDisplayMode(_ call: CAPPluginCall) {
        let mode = jsString(call.options["mode"]) ?? "fit"
        withPlayer(call) { $0.setDisplayMode(mode) }
    }

    @objc func playerSetAudio(_ call: CAPPluginCall) {
        let trackId = jsString(call.options["trackId"])
        withPlayer(call) { $0.setAudio(trackId: trackId) }
    }

    @objc func playerSetSubtitle(_ call: CAPPluginCall) {
        let trackId = jsString(call.options["trackId"])
        withPlayer(call) { $0.setSubtitle(trackId: trackId) }
    }

    @objc func playerSetPip(_ call: CAPPluginCall) {
        call.resolve()
    }

    // MARK: App

    @objc func appOpenExternal(_ call: CAPPluginCall) {
        guard let raw = jsString(call.options["url"]), !raw.isEmpty else {
            call.reject("A URL is required")
            return
        }
        guard let url = URL(string: raw),
              let scheme = url.scheme?.lowercased(),
              scheme == "http" || scheme == "https",
              let host = url.host,
              !host.isEmpty else {
            call.reject("Only http(s) links can open externally")
            return
        }
        DispatchQueue.main.async {
            UIApplication.shared.open(url, options: [:]) { success in
                if success {
                    call.resolve()
                } else {
                    call.reject("No app can open that link")
                }
            }
        }
    }

    @objc func appDataDir(_ call: CAPPluginCall) {
        call.resolve(["path": NSHomeDirectory()])
    }

    @objc func appSetFullscreen(_ call: CAPPluginCall) {
        let fullscreen = jsBool(call.options["fullscreen"]) ?? false
        DispatchQueue.main.async { [weak self] in
            if let viewController = self?.bridge?.viewController as? VelaViewController {
                viewController.setFullscreen(fullscreen)
            }
            call.resolve()
        }
    }

    @objc func appSetOrientation(_ call: CAPPluginCall) {
        let orientation = jsString(call.options["orientation"]) ?? "auto"
        DispatchQueue.main.async { [weak self] in
            if let viewController = self?.bridge?.viewController as? VelaViewController {
                viewController.setOrientationLock(orientation)
            }
            call.resolve()
        }
    }

    @objc func appInfo(_ call: CAPPluginCall) {
        let version = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "1.0"
        call.resolve([
            "version": version,
            "platform": "ios"
        ])
    }

    @objc func appCheckUpdate(_ call: CAPPluginCall) {
        call.resolve(["version": NSNull()])
    }
}
