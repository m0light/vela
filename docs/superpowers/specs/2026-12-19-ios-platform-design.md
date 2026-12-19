# iOS platform, unsigned CI builds and free SideStore distribution

**Date:** 2026-12-19
**Status:** Approved 2026-12-19; implementation starts on `feature/ios-platform`
**Scope:** Ship Vela on iPhone with zero paid services: a Capacitor iOS shell, a
Swift `VelaNative` bridge and AVPlayer engine, a GitHub Actions macOS build that
produces an unsigned IPA, and on-device signing through SideStore with a free
Apple ID.

## 1. Intent

The owner has an iPhone and a Windows PC, no Mac, and will not pay for anything.
They want Vela installed on their phone, and they want friends to be able to
install it on their own phones without USB or a PC once SideStore is set up.

The current app is a React renderer packaged by Electron (desktop) and Capacitor
Android (`android/`, Kotlin/Java `VelaNativePlugin`). There is no `ios/` project
and no Swift code. The renderer already routes all privileged work through
`Platform` (`src/lib/platform/types.ts`) and the `VelaNative` wire contract
(`src/lib/platform/native/bridge.ts`), so iOS work is a native implementation of
that contract, not a renderer rewrite.

## 2. Goals

- A GitHub Actions macOS workflow builds an **unsigned IPA** on every manual run
  and uploads it as a downloadable artifact.
- The app boots on a physical iPhone, shows the real catalogue, persists the
  library/progress, and installs/refreshes with a **free Apple ID** through
  SideStore (Sideloadly as the simplest USB first-install fallback).
- `VelaNative` on iOS matches the Android contract: HTTPS bridge, SQLite,
  Keychain secrets, app methods, player events.
- Playback works in Vela's own chrome using `AVPlayer` with provider headers
  attached by a custom `AVAssetResourceLoaderDelegate`.
- Friends install the same unsigned IPA on their own devices by signing it with
  their own free Apple ID; no shared certificate and no paid developer account.
- `pnpm check` stays green. Native code stays outside `tsc`/ESLint like
  `android/`.

## 3. Non-goals and limits

- Paid Apple Developer Program, TestFlight, App Store, AltStore PAL.
- PiP, lock-screen/MediaSession controls, AirPlay, background downloads or
  background playback (documented limits, same as the mobile plan's v1).
- DASH on iOS: `AVPlayer` plays HLS and progressive files, not DASH. A DASH
  candidate is rejected by the player and `PlaybackSession` moves to the next
  lane/server; if a provider only has DASH that lane shows the normal error card.
- Offline playback, tablet layouts, online subtitle account work beyond what the
  existing shared renderer already provides.
- Making the source repo public. Only the IPA may need a public link.

## 4. Approaches

**A. GitHub Actions macOS runner → unsigned IPA → free Apple ID signing on the
device with SideStore (chosen).** No Mac and no paid account needed. Each user
signs with their own Apple ID; SideStore refreshes every 7 days on-device. Matches
`MOBILE_PLATFORM_PLAN.md` §2. Costs $0 within GitHub's free allowance (private
repo: 200 macOS minutes/month on the free plan; public standard runners are
free). Trade-off: no local CI runs from Windows, 7-day expiry, one-time SideStore
setup per device.

**B. Borrow/rent a Mac with Xcode.** Fastest direct-on-device loop, but requires
Mac hardware the owner does not have; it also still needs the Swift bridge. Not
chosen.

**C. Paid signing/CI (Apple Developer $99, TestFlight, Codemagic).** Removes the
7-day refresh, but violates the no-payment constraint. Not chosen.

**D. PWA / Add to Home Screen.** No native fetch headers, no native player, and
provider origins don't allow CORS from the web origin. Cannot satisfy the app.
Not chosen.

## 5. Design

### 5.1 Repository and worktree

- Work happens on `feature/ios-platform` in `.worktrees/ios`; the owner's dirty
  `feature/home-hero-split` checkout is untouched.
- Add `@capacitor/ios@^9.0.0` to `package.json` / `pnpm-lock.yaml`.
- Generate `ios/` with Capacitor's **SPM** template (Capacitor 9 default; no
  CocoaPods, no Podfile). Keep `ios/App/App.xcodeproj`, `App/`, and the locally
  referenced `CapApp-SPM/Package.swift`; ignore generated `public/`, config
  copies and build output in `ios/.gitignore`.
- `scripts/build-mobile.mjs ios` continues to mean "build web + `cap sync ios`".
  Add a small `scripts/build-ios-ipa.sh` (run on the macOS runner) that calls
  `xcodebuild` and packages `Payload/App.app` into `vela-ios-unsigned.ipa`.
- Create a **private** GitHub repository from this worktree (`m0light/vela`, or
  the next available name) and push the branch. Embed the existing `.env`
  credentials as GitHub Actions secrets (`VELA_TMDB_READ_TOKEN`,
  `VELA_TMDB_API_KEY`, `VELA_OPENSUBTITLES_API_KEY`, `VELA_WYZIE_API_KEY`) so CI
  builds have catalogue data. These are build-time keys and already get inlined
  into the mobile bundle by design.

### 5.2 CI workflow (`.github/workflows/ios.yml`)

- Trigger: `workflow_dispatch` only (plus optionally a tag trigger later), with
  `concurrency` cancel-in-progress, `timeout-minutes: 30`, and a path/ref guard
  left to manual dispatch to conserve free macOS minutes.
- Steps on `macos-latest` (Node 22 + pnpm 11):
  1. checkout;
  2. `pnpm install --frozen-lockfile` (pnpm store cache);
  3. `node scripts/build-mobile.mjs ios` with the four `VELA_*` secrets in env
     (web build with `VELA_MOBILE=1` + mobile CSP + `VITE_DEV_ROUTES=1` + `cap
     sync ios`, which resolves SPM packages);
  4. `bash scripts/build-ios-ipa.sh`:
     `xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration
     Release -sdk iphoneos -derivedDataPath ios/build CODE_SIGNING_ALLOWED=NO
     CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY="" build`, then zip
     `Payload/App.app` into `dist/vela-ios-unsigned.ipa`;
  5. upload the IPA with `actions/upload-artifact@v4` (30-day retention).
- Log the resolved Xcode version; pin the runner label only if `macos-latest`
  drifts.
- Free quota discipline: one manual run per verification round, no PR/push
  triggers. If the private quota runs out, the fallback is making the repo
  public (unlimited standard runners) — noted in docs as the owner's call.
- Distribution for friends uses the same unsigned IPA: download from the Actions
  artifact (or a public release in a separate public `vela-builds` repo later)
  and sign on-device. The source repo stays private.

### 5.3 iOS shell and WebView hardening

New Swift sources in `ios/App/App/`:

| File | Responsibility |
|---|---|
| `VelaViewController.swift` | `CAPBridgeViewController` subclass: registers plugin, swaps the navigation/UI delegate for a restrictive forwarder, owns the player surface and orientation/status-bar overrides, and toggles WKWebView transparency while a native surface is open. |
| `VelaNativePlugin.swift` | Capacitor plugin `VelaNative` (`CAPPlugin`, `CAPBridgedPlugin`): HTTP, SQLite, Keychain secrets, app methods, player command forwarding. |
| `VelaPlayer.swift` | `AVPlayer` engine on the main thread: item lifecycle, observations, events, tracks, levels, cues, display mode, rate/volume/seek. |
| `VelaResourceLoader.swift` | `AVAssetResourceLoaderDelegate` for the custom media scheme: rewrite scheme → HTTPS, attach header rules per host/path, rewrite playlist URLs back to the custom scheme, serve bytes/keys/cues. |
| `CapacitorView.swift` (edit) | Return `VelaViewController` instead of `CAPBridgeViewController`. |
| `App.swift` / `AppDelegate.swift` (edit) | Keep the SwiftUI scene entry; let the view controller own supported orientations and status bar. |

Hardening mirrors `MainActivity.java` / `electron/navigation.ts`:

- Top-level navigation only to `https://localhost`; other main-frame navigations
  are cancelled (not opened in Safari — Capacitor's default opens them, so the
  delegate forwarder intercepts before the stock handler).
- `window.open` / `target=_blank` denied (no new web views).
- Downloads rejected (`decidePolicyFor navigationResponse` with
  `canShowMIMEType == false`, `shouldPerformDownload`, and a `WKDownloadDelegate`
  that cancels if one starts).
- Link previews disabled, file/data access disabled, JS window opening disabled;
  existing build-time CSP meta stays the primary script/network policy.
- Debug WebView inspection is not enabled in release builds.

### 5.4 `VelaNativePlugin` parity

Method names and wire shapes match `src/lib/platform/native/bridge.ts` exactly.
The renderer stays the source of truth for provider host rules and only sends
resolved headers/rules.

- **HTTP (`httpRequest` / `httpCancel`)**: `URLSession` (ephemeral configuration,
  no cookie persistence) with per-request timeout, `followRedirects` honored via
  a per-request delegate, task map keyed by request `id` for cancellation.
  Reject non-HTTPS URLs, restricted headers (`host`, `connection`,
  `content-length`, `transfer-encoding`, `upgrade`), and bodies over 12 MiB text
  / 24 MiB binary. Default `User-Agent` from the shell's WKWebView; skip the
  default when the caller supplied one. Text detection mirrors Android
  (`text/*`, json, xml, javascript, mpegurl); other payloads return base64 with
  `bodyEncoding: "base64"`. Response headers join repeated values with `", "`.
  Return `status`, `finalUrl`, `headers`, `body`, `bodyEncoding`.
- **SQLite (`dbOpen` / `dbExecute` / `dbQuery`)**: system `SQLite3` module, one
  writable database in Application Support named by the validated
  `[A-Za-z0-9_.-]+` argument, foreign keys ON, WAL. Typed bind parameters
  (string/double/null; integers come through JSON numbers). `exec` binds and
  returns `changes` + `lastInsertId`; `query` maps integer/real/text/blob
  (base64)/null. Operations serialized on a dedicated queue; results resolved on
  the main queue through Capacitor.
- **Secrets (`secretsGet/Set/Delete`)**: Keychain generic-password items under a
  fixed service, allowlist exactly the six `SecretKey` values
  (`TmdbApiKey`, `JellyfinToken`, `OpenSubtitlesApiKey`, `OpenSubtitlesUsername`,
  `OpenSubtitlesPassword`, `WyzieApiKey`); reject anything else. Missing item
  resolves `{}` (renderer already normalizes `undefined` to `null`). Accessible
  after first unlock, this device only.
- **App methods**: `appOpenExternal` opens only http/https via
  `UIApplication.shared.open`; `appDataDir` returns the app's data container path;
  `appSetFullscreen` hides/restores the status bar (and home indicator via the
  view controller); `appSetOrientation` supports `auto`/`portrait`/`landscape`
  through the view controller's orientation override and iOS 16 geometry update;
  `appInfo` returns `CFBundleShortVersionString` and `"ios"`; `appCheckUpdate`
  returns `{ version: null }` for now.
- **Player commands**: forward to `VelaPlayer` on the main thread; `playerOpen`
  rejects non-HTTPS streams and unsupported `dash` formats. Unknown/unimplemented
  methods (e.g. `playerSetPip`) resolve as no-ops so the contract stays intact.

### 5.5 Native player (AVPlayer + custom scheme)

- **Surface**: a `UIView` hosting an `AVPlayerLayer` inserted below the WKWebView
  in `VelaViewController` (WKWebView transparent while the player is open,
  restored to `#0d0e10` on close), matching Android's TextureView-below-WebView
  arrangement. The React chrome stays above and transparent via the existing
  `data-native-surface` CSS.
- **Custom scheme**: `AVURLAsset` uses a private scheme (e.g.
  `vela-https://…`). `VelaResourceLoader` intercepts every request and:
  - maps the custom scheme back to `https`;
  - applies the default headers + first-match host/path rules received from
    TypeScript (`nativeStreamHeaderRules`), mirroring `ProviderDataSource`;
  - rewrites the response playlist body so every absolute `https://` URL
    (variants, segments, AES key URIs, ext-x-map) becomes the custom scheme —
    otherwise AVPlayer would fetch those directly without headers;
  - satisfies content-type/length requests and byte-range data requests from
    `URLSession`, with a short-lived cache for playlists and keys;
  - rejects requests that are not HTTPS after mapping.
- **Events**: periodic `addPeriodicTimeObserver` (~0.5 s while playing, slower
  when paused) emits `position` (`positionSeconds`, `durationSeconds`, `playing`,
  `playWhenReady`, `bufferedEndSeconds`, `videoHeight`); item status/error emits
  `error` with message + position; `AVPlayerItemDidPlayToEndTime` emits `ended`
  and stops the ticker. All emitted through `notifyListeners("playerEvent", …)`.
  Events match `NativePlayerEvent` in `src/lib/playback/native-player-types.ts`.
- **Commands**: `open` (start at `startAtSeconds`, autoplay when true, configure
  audio session `.playback`), `close`, `play`, `pause`, `seek`, `setVolume`
  (volume + muted), `setRate` (clamped 0.25–4), `setDisplayMode` (`fit` →
  `.resizeAspect`, `fill` → `.resize`, `zoom` → `.resizeAspectFill`),
  `setQuality` from parsed master-playlist heights (pin best bitrate at that
  height via `preferredPeakBitRate`; `auto`/null clears), `setAudio` and
  `setSubtitle` via `AVMediaSelectionGroup` options.
- **Tracks/levels/cues**: emit `tracks` (audio + legible options from
  `AVMediaSelectionGroup`, stable string ids, labels, language, selected,
  forced=false) and `levels` (heights/bitrates parsed from the master playlist,
  `selectedHeight`) when the asset loads and after changes. Use
  `AVPlayerItemLegibleOutput` with `suppressesPlayerRendering = true` to emit
  `cues` (`presentationTimeSeconds`, text; empty text closes the cue) so the
  existing React subtitle controller and offset keep working.
- **Lifecycle**: pause on app background/`handleOnPause`-equivalent
  notifications; release player, observers and time observer in `close`/deinit;
  restore the opaque WebView. Audio session deactivated on close.
- **Quality limitation**: `AVPlayer` does not expose exact rung selection; pinning
  a height is approximated with the bitrate cap of that rung. This is accepted
  for v1 and documented.

### 5.6 Renderer changes

Expected to be zero or near-zero:

- `isNative()` already detects `Capacitor.platform === 'ios'`; `createNativePlatform`
  is platform-agnostic.
- `PlaybackSession` already treats a native player open/error as fatal and moves
  to the next lane; DASH rejection therefore falls through naturally.
- Check the `data-native-surface` CSS/transparency hooks on WKWebView during
  device verification; any fix stays in the shared native adapter or CSS, not in
  iOS-only renderer branches.

### 5.7 Distribution and install instructions

Add `docs/ios-install.md` (and link it from `AGENTS.md` / the mobile plan log):

- **One-time SideStore setup** (needs any computer once for the pairing file and
  installing SideStore; after that all refreshes happen on-device over Wi-Fi with
  the VPN/pairing solution SideStore requires). Enable Developer Mode on iOS and
  trust the developer profile.
- **Install/refresh Vela**: download the unsigned IPA from the Actions artifact
  (or a public builds link) → SideStore → `+` → install from Files/URL → sign
  with the user's own free Apple ID. 7-day expiry, auto/manual refresh in
  SideStore, data survives refresh/update.
- **Sideloadly fallback (USB)**: simplest first install/refresh from Windows
  using the connected iPhone and a free Apple ID; same 7-day expiry; use for the
  owner's device while setting up SideStore.
- **Friends**: each signs the unsigned IPA with their own Apple ID. One-time
  PC/USB help may be needed to install SideStore on a friend's phone; after that
  they only need the IPA link and Wi-Fi. Never share an Apple ID or a signing
  certificate. Public sharing of the IPA exposes any build-time API keys baked
  into it; use a dedicated key if the IPA link is public.
- Document free-account limits (3 apps, ~10 App IDs/week, 7-day expiry) and the
  paid TestFlight upgrade path (no code change).

### 5.8 Testing and acceptance

- `pnpm check` stays green on the branch.
- CI workflow produces `vela-ios-unsigned.ipa` with `code 0`; fix Swift compile
  errors through short CI iterations.
- On-device gates (owner, via SideStore/Sideloadly):
  1. app boots on iPhone, catalogue loads from TMDB (or sample fallback), no
     external navigation/popups/downloads;
  2. settings/secret changes and library/progress survive relaunch and re-sign;
  3. `#/dev/providers` matrix runs on-device (target 7/7 as on Android);
  4. HLS playback starts, pause/seek/resume works, audio/subtitle tracks switch,
     quality pin/auto works, embedded cues render with offset, display modes and
     rotate work, background pauses;
  5. SideStore refresh keeps data; a friend can install from the shared IPA with
     their own Apple ID.
- Native Swift isn't unit-tested in this pass; existing TS contract tests with
  injected fake bridges remain the renderer-side guard.

## 6. Risks

| Risk | Mitigation |
|---|---|
| Swift can't compile locally (Windows) | Keep Swift conservative, use CI as the compiler; small reviewable commits; use a subagent review pass before pushing |
| 200 free macOS min/month on private repo | Manual-dispatch workflow, cancel-in-progress, one run per fix, cache pnpm store; public-repo fallback if needed |
| `AVAssetResourceLoaderDelegate` playlist/segment quirks | Rewrite all nested URLs to the custom scheme; cache playlists/keys briefly; test with the existing provider matrix and sample HLS |
| Provider CDN blocks URLSession | Mirror Android's headers/UA; optional hidden-WKWebView resolver is a later fallback, not v1 |
| Free Apple ID 7-day expiry | SideStore on-device refresh; clear guide; optional paid TestFlight later |
| SideStore first install needs a PC | One-time setup with owner's PC; Sideloadly as simpler USB path |
| Public IPA exposes built-in TMDB/subtitle keys | Keep repos private by default; use a dedicated key if sharing IPA publicly |
| Capacitor's default iOS navigation opens links in Safari and `_blank` windows | Replace/forward WKNavigationDelegate & WKUIDelegate in `VelaViewController` with deny-by-default policy |
| `AVPlayer` has no exact rung pinning | Approximate via peak bitrate cap; document; UI still offers heights from master playlist |
| DASH-only provider path | Reject with error event; `PlaybackSession` excludes lane and tries next server |
