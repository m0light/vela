import UIKit
import WebKit
import Foundation
import Capacitor

/// Canonical `scheme://host` key for origin checks. Ports, paths, queries and
/// fragments are ignored; user info is rejected so a crafted URL cannot borrow
/// the app's own origin. Returns nil for non-hierarchical URLs (`about:`,
/// `data:`, `blob:`, `file:` with no host) so they are denied.
private func velaOriginKey(for url: URL?) -> String? {
    guard let url = url,
          let components = URLComponents(url: url, resolvingAgainstBaseURL: false),
          components.user == nil,
          components.password == nil,
          let scheme = components.scheme?.lowercased(),
          let host = components.host?.lowercased(),
          !scheme.isEmpty,
          !host.isEmpty
    else {
        return nil
    }
    return "\(scheme)://\(host)"
}

final class VelaViewController: CAPBridgeViewController {
    /// Hosts the native player surface. Sits behind the web view and stays
    /// hidden until the player opens; VelaPlayer owns its contents.
    let playerContainer = UIView()

    private let defaultOrientationMask: UIInterfaceOrientationMask = VelaViewController.defaultOrientationMaskFromPlist()
    private var orientationLock: UIInterfaceOrientationMask?
    private var fullscreenActive = false
    private var navigationDelegateProxy: VelaNavigationDelegate?
    private var uiDelegateProxy: VelaUIDelegate?

    // MARK: - Lifecycle

    override func viewDidLoad() {
        super.viewDidLoad()

        guard let webView = self.webView else { return }

        // Capacitor makes the WKWebView the controller's root view. Wrap it so
        // the native player surface can sit directly behind the (temporarily
        // transparent) web view while playback is active.
        let root = UIView(frame: webView.frame)
        root.backgroundColor = UIColor(red: 13.0 / 255.0, green: 14.0 / 255.0, blue: 16.0 / 255.0, alpha: 1.0)
        root.autoresizingMask = [.flexibleWidth, .flexibleHeight]

        playerContainer.frame = root.bounds
        playerContainer.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        playerContainer.backgroundColor = .black
        playerContainer.isHidden = true

        webView.frame = root.bounds
        webView.autoresizingMask = [.flexibleWidth, .flexibleHeight]

        root.addSubview(playerContainer)
        root.addSubview(webView)
        self.view = root

        // The WebView is the app shell, never a browser.
        webView.allowsLinkPreview = false
        webView.allowsBackForwardNavigationGestures = false
        webView.configuration.preferences.isElementFullscreenEnabled = false
        webView.configuration.preferences.javaScriptCanOpenWindowsAutomatically = false
    }

    override func webViewConfiguration(for instanceConfiguration: InstanceConfiguration) -> WKWebViewConfiguration {
        let configuration = super.webViewConfiguration(for: instanceConfiguration)
        // Apply these before the web view copies its configuration. WKWebView
        // does not expose a public toggle for local file/data access; the
        // navigation delegate below restricts the shell to the app origin and
        // cancels downloads instead.
        configuration.preferences.isElementFullscreenEnabled = false
        configuration.preferences.javaScriptCanOpenWindowsAutomatically = false
        return configuration
    }

    override func capacitorDidLoad() {
        super.capacitorDidLoad()

        if let bridge = bridge {
            bridge.registerPluginInstance(VelaNativePlugin())
        }

        guard let webView = self.webView else { return }

        // Capture the app's own origins (scheme + host, ports stripped) after
        // the bridge configuration is available and before the first load.
        var origins = Set<String>()
        if let config = bridge?.config {
            if let key = velaOriginKey(for: config.localURL) {
                origins.insert(key)
            }
            if let key = velaOriginKey(for: config.serverURL) {
                origins.insert(key)
            }
        }

        // Capacitor's stock WebViewDelegationHandler opens non-app URLs and
        // target=_blank links in Safari. Replace both delegates with strict
        // proxies; keep strong references because WKWebView holds them weakly.
        let navigation = VelaNavigationDelegate(inner: webView.navigationDelegate, owner: self, allowedOrigins: origins)
        let ui = VelaUIDelegate()
        navigationDelegateProxy = navigation
        uiDelegateProxy = ui
        webView.navigationDelegate = navigation
        webView.uiDelegate = ui
    }

    // MARK: - Fullscreen

    // CAPBridgeViewController owns `prefersHomeIndicatorAutoHidden` (it reads
    // Capacitor's SystemBars plugin), so this subclass cannot override it.
    // Toggle both bars through the built-in SystemBars JS plugin instead; the
    // status bar still flips immediately via the native setter.
    private func setHomeIndicatorHidden(_ hidden: Bool) {
        let method = hidden ? "hide" : "show"
        let js = """
        try {
          var sb = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.SystemBars;
          if (sb && sb.\(method)) { sb.\(method)({ bar: 'NavigationBar' }); }
        } catch (e) {}
        """
        bridge?.eval(js: js)
    }

    func setFullscreen(_ fullscreen: Bool) {
        if !Thread.isMainThread {
            DispatchQueue.main.async { [weak self] in
                self?.setFullscreen(fullscreen)
            }
            return
        }

        fullscreenActive = fullscreen
        setStatusBarVisible(!fullscreen)
        setHomeIndicatorHidden(fullscreen)
    }

    // MARK: - Orientation

    override var supportedInterfaceOrientations: UIInterfaceOrientationMask {
        return orientationLock ?? defaultOrientationMask
    }

    /// Accepts "portrait", "landscape", or "auto" (anything else unlocks).
    func setOrientationLock(_ orientation: String) {
        if !Thread.isMainThread {
            DispatchQueue.main.async { [weak self] in
                self?.setOrientationLock(orientation)
            }
            return
        }

        switch orientation.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() {
        case "portrait":
            orientationLock = .portrait
        case "landscape":
            orientationLock = .landscape
        default:
            orientationLock = nil
        }

        setNeedsUpdateOfSupportedInterfaceOrientations()
        if let scene = viewIfLoaded?.window?.windowScene {
            scene.requestGeometryUpdate(.iOS(interfaceOrientations: supportedInterfaceOrientations), errorHandler: { _ in })
        }
    }

    private static func defaultOrientationMaskFromPlist() -> UIInterfaceOrientationMask {
        let info = Bundle.main.infoDictionary
        let iPadNames = UIDevice.current.userInterfaceIdiom == .pad
            ? info?["UISupportedInterfaceOrientations~ipad"] as? [String]
            : nil
        let names = iPadNames ?? info?["UISupportedInterfaceOrientations"] as? [String] ?? []
        var mask = UIInterfaceOrientationMask()
        for name in names {
            switch name {
            case "UIInterfaceOrientationPortrait":
                mask.insert(.portrait)
            case "UIInterfaceOrientationPortraitUpsideDown":
                mask.insert(.portraitUpsideDown)
            case "UIInterfaceOrientationLandscapeLeft":
                mask.insert(.landscapeLeft)
            case "UIInterfaceOrientationLandscapeRight":
                mask.insert(.landscapeRight)
            default:
                break
            }
        }
        return mask.isEmpty ? [.portrait, .landscapeLeft, .landscapeRight] : mask
    }
}

/// Keeps the WKWebView inside the app shell. Only the app's own origins may
/// navigate; downloads and external URLs are cancelled without opening Safari
/// or any other app. Everything else is forwarded to Capacitor's original
/// WebViewDelegationHandler so the bridge keeps working.
final class VelaNavigationDelegate: NSObject, WKNavigationDelegate {
    private weak var inner: WKNavigationDelegate?
    private weak var owner: VelaViewController?
    private let allowedOrigins: Set<String>

    init(inner: WKNavigationDelegate?, owner: VelaViewController?, allowedOrigins: Set<String>) {
        self.inner = inner
        self.owner = owner
        self.allowedOrigins = allowedOrigins
        super.init()
    }

    private func isAllowed(_ url: URL?) -> Bool {
        guard let url = url, let key = velaOriginKey(for: url), allowedOrigins.contains(key) else {
            return false
        }
        // Require the literal canonical prefix (`scheme://host`) so a forwarded
        // decision also passes Capacitor's own prefix check instead of falling
        // through to its "open externally" branch.
        return url.absoluteString.hasPrefix(key)
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        // New windows are always denied; VelaUIDelegate also returns nil.
        guard navigationAction.targetFrame != nil,
              let url = navigationAction.request.url,
              !navigationAction.shouldPerformDownload,
              isAllowed(url),
              !CapacitorBridge.isInternalProxyPath(url.path)
        else {
            decisionHandler(.cancel)
            return
        }

        if let inner = inner, inner.responds(to: NSSelectorFromString("webView:decidePolicyForNavigationAction:decisionHandler:")) {
            inner.webView?(webView, decidePolicyFor: navigationAction, decisionHandler: decisionHandler)
        } else {
            decisionHandler(.allow)
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        guard navigationResponse.canShowMIMEType else {
            decisionHandler(.cancel)
            return
        }

        let response = navigationResponse.response
        guard isAllowed(response.url) else {
            decisionHandler(.cancel)
            return
        }

        if let http = response as? HTTPURLResponse,
           let disposition = http.value(forHTTPHeaderField: "Content-Disposition"),
           disposition.lowercased().contains("attachment") {
            decisionHandler(.cancel)
            return
        }

        if let inner = inner, inner.responds(to: NSSelectorFromString("webView:decidePolicyForNavigationResponse:decisionHandler:")) {
            inner.webView?(webView, decidePolicyFor: navigationResponse, decisionHandler: decisionHandler)
        } else {
            decisionHandler(.allow)
        }
    }

    // MARK: - Forwarded lifecycle (Capacitor's bridge relies on these)

    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        inner?.webView?(webView, didStartProvisionalNavigation: navigation)
    }

    func webView(_ webView: WKWebView, didReceiveServerRedirectForProvisionalNavigation navigation: WKNavigation!) {
        inner?.webView?(webView, didReceiveServerRedirectForProvisionalNavigation: navigation)
    }

    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        inner?.webView?(webView, didCommit: navigation)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        inner?.webView?(webView, didFinish: navigation)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        inner?.webView?(webView, didFail: navigation, withError: error)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        inner?.webView?(webView, didFailProvisionalNavigation: navigation, withError: error)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        inner?.webViewWebContentProcessDidTerminate?(webView)
    }

    func webView(_ webView: WKWebView, didReceive challenge: URLAuthenticationChallenge, completionHandler: @escaping @MainActor (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) {
        // WebViewDelegationHandler rejects every challenge it does not hand to
        // a plugin, so forwarding preserves the fail-closed default.
        if let inner = inner, inner.responds(to: NSSelectorFromString("webView:didReceiveAuthenticationChallenge:completionHandler:")) {
            inner.webView?(webView, didReceive: challenge, completionHandler: completionHandler)
        } else {
            completionHandler(.rejectProtectionSpace, nil)
        }
    }
}

/// Blocks `window.open` and `target=_blank`: returning nil discards the new
/// web view without ever handing its URL to Safari or another app.
final class VelaUIDelegate: NSObject, WKUIDelegate {
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        return nil
    }
}
