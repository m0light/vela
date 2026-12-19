# iOS Platform Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build Vela for iPhone with zero paid services: Capacitor iOS shell, Swift `VelaNative` bridge + AVPlayer engine, GitHub Actions unsigned IPA, free-Apple-ID SideStore signing.

**Architecture:** Reuse the shared renderer and `VelaNative` wire contract. A Swift Capacitor plugin implements HTTP (URLSession), SQLite (`SQLite3`), Keychain secrets, app methods and a main-thread `AVPlayer` engine whose `AVAssetResourceLoaderDelegate` injects provider headers. A macOS GitHub Actions runner cross-compiles with SPM and packages an unsigned IPA. No CocoaPods, no paid Apple account.

**Tech Stack:** Capacitor 9 iOS (SPM), Swift 5.9 / iOS 16+, SwiftUI scene template, AVFoundation, WebKit, SQLite3, Security (Keychain), GitHub Actions macOS runner, SideStore / Sideloadly for free-Apple-ID signing.

**Spec:** `docs/superpowers/specs/2026-12-19-ios-platform-design.md`

## Global Constraints

- Zero paid services: free GitHub plan, free Apple ID, no Apple Developer Program, SideStore/Sideloadly only.
- Work only in `.worktrees/ios` on `feature/ios-platform`; never touch the dirty `feature/home-hero-split` checkout.
- Native code lives under `ios/**` outside `tsc`/ESLint/Prettier gates; `pnpm check` must stay green.
- Wire names/shapes match `src/lib/platform/native/bridge.ts` and `src/lib/playback/native-player-types.ts` exactly; provider hosts never appear in Swift.
- Secrets allowlist is exactly: `TmdbApiKey`, `JellyfinToken`, `OpenSubtitlesApiKey`, `OpenSubtitlesUsername`, `OpenSubtitlesPassword`, `WyzieApiKey`.
- Only HTTPS network traffic; deny non-app navigation, popups and downloads in the WKWebView.
- Never log credentials, stream URLs/tokens or subtitle contents.
- iOS deployment target 16.0; SPM only (no Podfile/CocoaPods).
- CI workflow must be manual (`workflow_dispatch`), cancel-in-progress, timeout ≤ 30 min, to conserve free macOS minutes.

## Review Focus

- Non-app URL navigations (link taps, `target=_blank`, JS `window.open`, redirects) must reach neither Safari nor a new web view.
- `httpRequest` rejects non-HTTPS URLs and restricted headers, and returns binary payloads base64-encoded so segments/artwork decode.
- Absolute URLs inside HLS playlists (variants, segments, `EXT-X-KEY` URIs) are rewritten to the custom scheme so headers are applied to every child request.
- SQLite bind/query typing preserves nulls, integers, reals, text and blob(base64) and returns `changes`/`lastInsertId`.
- Free-ID 7-day expiry: docs explain SideStore refresh and that data survives re-signing; no shared Apple ID/certificate instructions.

---

### Task 1: Scaffold iOS project, dependency, scripts and CI

**Files:**
- Modify: `package.json`, `pnpm-lock.yaml`
- Create: `ios/**` (Capacitor 9 SPM template via `cap add ios`), `ios/.gitignore`
- Create: `scripts/build-ios-ipa.sh`
- Create: `.github/workflows/ios.yml`
- Modify: `capacitor.config.ts` (add `ios: { contentInset: 'never', allowLinkPreviews: false }`)
- Modify: `scripts/build-mobile.mjs` (no behavior change unless needed for iOS on Windows)

**Interfaces:**
- Produces: `ios/App/App.xcodeproj` target/scheme `App`, bundle id `app.vela.mobile`, display name `CeeMax`.
- Produces: `dist/vela-ios-unsigned.ipa` containing `Payload/App.app`.
- Produces: workflow `iOS Build` uploads artifact `vela-ios-unsigned-ipa`.

- [ ] Add `@capacitor/ios@^9.0.0` with `pnpm add`, run `pnpm install`, run `pnpm exec cap add ios`, verify `ios/App/CapApp-SPM/Package.swift` references `node_modules/@capacitor/ios`.
- [ ] Configure iOS in `capacitor.config.ts` and verify `pnpm mobile:sync` / `node scripts/build-mobile.mjs ios` copies web assets (works on Windows for sync).
- [ ] Create `scripts/build-ios-ipa.sh` with `xcodebuild ... CODE_SIGNING_ALLOWED=NO` + Payload zip, `chmod +x` via git executable bit.
- [ ] Create `.github/workflows/ios.yml` per spec §5.2; secrets passed on the build step.
- [ ] Verify locally: `pnpm check` green; commit scaffold.

### Task 2: Swift bridge (HTTP, SQLite, Keychain, app methods)

**Files:**
- Create: `ios/App/App/VelaNativePlugin.swift`

**Interfaces:**
- Produces: `@objc(VelaNativePlugin) final class VelaNativePlugin: CAPPlugin, CAPBridgedPlugin`
  - `identifier = "VelaNativePlugin"`, `jsName = "VelaNative"`, `pluginMethods` listing every method in `VelaNativeBridge` except `addListener`.
  - Calls `VelaPlayer` (Task 3 interface) and `(bridge?.viewController as? VelaViewController)` (Task 4 interface: `playerContainer`, `setFullscreen(_:)`, `setOrientationLock(_:)`).
- Consumes: `ProviderHeaderRule` and `VelaPlayer` signatures from Task 3.

- [ ] Implement HTTP bridge with ephemeral `URLSession`, per-request delegate for `followRedirects`, cancellation map keyed by `id`, 12 MiB text / 24 MiB binary limits, UA from `webView` JS `navigator.userAgent` with fallback, textual content-type detection matching `VelaNativePlugin.java`.
- [ ] Implement SQLite bridge on a serial queue with `SQLite3`, WAL + foreign keys, typed bind/query mapping, `changes`/`lastInsertId`.
- [ ] Implement Keychain secrets with the six-key allowlist and missing → `{}` resolution.
- [ ] Implement app methods: `appOpenExternal`, `appDataDir`, `appSetFullscreen`, `appSetOrientation`, `appInfo`, `appCheckUpdate`; player command forwarding including `playerSetPip` no-op; reject `dash`/`.mpd` and non-HTTPS streams on `playerOpen`.
- [ ] Pause player on `UIApplication.didEnterBackgroundNotification`.
- [ ] Commit.

### Task 3: AVPlayer engine + custom-scheme resource loader

**Files:**
- Create: `ios/App/App/VelaResourceLoader.swift`
- Create: `ios/App/App/VelaPlayer.swift`

**Interfaces:**
- Produces in `VelaResourceLoader.swift`:
  - `static let scheme = "vela-https"` on `VelaResourceLoader`.
  - `struct ProviderHeaderRule { let host: String; let pathPrefix: String?; let headers: [String: String] }`
  - `struct VelaLevel { let height: Int; let bitrate: Int? }`
  - `final class VelaResourceLoader: NSObject, AVAssetResourceLoaderDelegate` with `init(defaultHeaders:rules:)`, `var onLevels: (([VelaLevel]) -> Void)?` (called on main queue after parsing master playlist), `func cancelAll()`.
- Produces in `VelaPlayer.swift`:
  - `final class VelaPlayer: NSObject` with `init(playerContainer: UIView, webView: WKWebView, emit: @escaping ([String: Any]) -> Void)`, `open(stream:format:startAtSeconds:autoplay:headers:headerRules:) throws`, `close()`, `play()`, `pause()`, `seek(to:)`, `setVolume(volume:muted:)`, `setRate(_:)`, `setQuality(height:)`, `setDisplayMode(_:)`, `setAudio(trackId:)`, `setSubtitle(trackId:)`, `pauseIfPlaying()`, `release()`.
  - Events match `NativePlayerEvent`: `position`, `ended`, `error`, `tracks`, `levels`, `cues`.

- [ ] Implement resource loader: scheme rewrite to https, header lookup (first host/path rule, default fallback), Range proxying for segments/progressive files, full-body HLS playlist rewrite (`https://` → `vela-https://`), master playlist level parsing, short-lived playlist/key cache, cancel handling.
- [ ] Implement player: `AVURLAsset` custom scheme, `AVPlayerItemLegibleOutput` cues (suppressed native rendering), media-selection tracks, periodic position events (~0.5 s), status/timeControlStatus/item notifications, quality via `preferredPeakBitRate`, display modes (`resizeAspect`/`resize`/`resizeAspectFill`), audio session `.playback`, transparent WKWebView + container visibility toggling, background pause, teardown.
- [ ] Commit.

### Task 4: Shell view controller + WebView hardening

**Files:**
- Create: `ios/App/App/VelaViewController.swift`
- Modify: `ios/App/App/CapacitorView.swift` (return `VelaViewController`)
- Inspect: `ios/App/App/App.swift`, `ios/App/App/AppDelegate.swift` (no change expected; delegate proxy forwards orientations)

**Interfaces:**
- Produces: `final class VelaViewController: CAPBridgeViewController` with `let playerContainer: UIView`, `func setFullscreen(_ fullscreen: Bool)`, `func setOrientationLock(_ orientation: String)`.
- In `capacitorDidLoad()`: register plugin instance `VelaNativePlugin()`; swap `webView.navigationDelegate` with a hardening proxy; replace `webView.uiDelegate` with a popup-denying delegate.
- In `viewDidLoad()`: after `super`, wrap `webView` and `playerContainer` in a root container view; `playerContainer` sits below the WebView and is hidden until VelaPlayer opens it.

- [ ] Implement navigation policy: allow only `config.localURL`/`config.serverURL` origin, cancel external URLs without opening Safari, cancel downloads/non-displayable MIME, deny popups, disable link previews.
- [ ] Forward the navigation-delegate callbacks Capacitor's `WebViewDelegationHandler` relies on (`didStartProvisionalNavigation` reset, finish/fail, process termination, auth challenge) so bridge lifecycle keeps working.
- [ ] Implement fullscreen (status bar hidden via `setStatusBarVisible`, home indicator auto-hide override) and orientation lock (mask override + `setNeedsUpdateOfSupportedInterfaceOrientations` + `requestGeometryUpdate`).
- [ ] Commit.

### Task 5: Register Swift files in Xcode project

**Files:**
- Modify: `ios/App/App.xcodeproj/project.pbxproj` (add `VelaNativePlugin.swift`, `VelaPlayer.swift`, `VelaResourceLoader.swift`, `VelaViewController.swift` to App group + Sources build phase).

- [ ] Add PBXFileReference, PBXBuildFile, group children and Sources entries with unique 24-hex IDs.
- [ ] Sanity-check project file references paths (`App/Vela*.swift`) and that `CapacitorView.swift` remains in Sources.
- [ ] Commit.

### Task 6: GitHub repo, secrets, CI build loop

**Files:**
- Remote/workflow side only.

- [ ] Create private GitHub repo (preferred `m0light/vela`, next available name if taken) and push `feature/ios-platform`.
- [ ] Upload `VELA_TMDB_READ_TOKEN`, `VELA_TMDB_API_KEY`, `VELA_OPENSUBTITLES_API_KEY`, `VELA_WYZIE_API_KEY` from root `.env` as repo Actions secrets without printing values.
- [ ] Dispatch `ios.yml`, iterate on Swift compile errors until the workflow is green and the IPA artifact exists.
- [ ] Verify local `pnpm check` still green.

### Task 7: Distribution docs and handoff

**Files:**
- Create: `docs/ios-install.md`
- Modify: `AGENTS.md` (iOS commands, signing, link to guide)
- Modify: `MOBILE_PLATFORM_PLAN.md` (implementation log for iOS milestones, limits, device status)
- Modify: `package.json` if `mobile:ios` should invoke a local helper message or stay sync-only.

- [ ] Write SideStore setup/refresh steps (pairing file, Developer Mode, VPN/pairing, free Apple ID limits, 7-day expiry, data survival), Sideloadly USB fallback, friend/multi-device steps, key-exposure warning, paid TestFlight upgrade path.
- [ ] Document artifact download → unzip → SideStore/Sideloadly steps.
- [ ] Commit; final summary with IPA location, on-device acceptance checklist and known untested items.
