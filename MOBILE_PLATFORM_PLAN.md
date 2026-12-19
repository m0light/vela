# Mobile Platform Plan — iOS & Android

Status: proposed
Date: 2026-12-04
Scope: ship Vela on iOS and Android without the App Store, without a paid Apple
account, and without a server in the media path.

This plan assumes the decisions below. Implementation order is **Android first,
then iOS** (see [Sequencing](#7-sequencing)); the sections are ordered iOS then
Android as requested.

## Decisions

| #   | Decision                                    | Consequence                                                                              |
| --- | ------------------------------------------- | ---------------------------------------------------------------------------------------- |
| D1  | **SQLite from day one** on both platforms   | 3–4 extra days, no data migration later; `Repository` contract must pass                 |
| D2  | **Vela's own player UI** on a native engine | ExoPlayer/AVPlayer carry the stream; the React chrome from `NativePlayer` is reused      |
| D3  | **No iframe fallback on mobile**            | Every provider must resolve natively; an unresolved provider is an error, not an ad page |
| D4  | **Capacitor**, not React Native             | Reuses the renderer, i18n, `Platform` seam and `playback/*` unchanged                    |
| D5  | **On-device resolution, no proxy**          | Same legal posture as desktop; the shell adds `Referer`/`Origin`, not a server           |
| D6  | **Free distribution first**, $99 later      | Android APK + iOS SideStore now; TestFlight is a signing swap, not a rewrite             |

Non-goals for v1: App Store / Play Store, push notifications, background
downloads, offline playback, AirPlay on the custom-scheme path, online subtitle
account features, tablet-specific layouts.

---

## 1. Shared foundation (built once)

Both platforms use the same renderer and the same plugin contract. Only the
native implementation of `VelaNative` differs.

### 1.1 Shell

- Add Capacitor with `android` and `ios` platforms.
- `App.tsx` already uses hash routing, which is what a packaged WebView needs.
- `Platform.kind` (`src/lib/platform/types.ts`) gains a native value; audit every
  `kind` switch. Add `src/lib/platform/native/` and keep the web and Electron
  adapters untouched.
- Every new string goes to `strings.en.ts` **and** `strings.ar.ts`.

### 1.2 The `VelaNative` plugin contract

One TypeScript interface, two implementations (Kotlin / Swift):

```
http.request({ url, method, headers, body, timeoutMs }) -> { status, headers, body, finalUrl }
http.cancel(id)
http.resolveViaWebView({ url, extract }) -> { url, headers }   // fallback only
player.open({ stream, startAt, headers }) -> void
player.close()
player.events() -> position, duration, playing, ended, error, trackChanged
secrets.get/set/delete
db.open/execute/query   (or a SQLite plugin)
```

### 1.3 Replacing `fetch`

On native startup, replace `globalThis.fetch` with an implementation over
`VelaNative.http`. This is the single change that removes CORS and makes the
existing resolvers work unmodified:

- `Platform.streams.setReferer(server)` stores the active provider id; the shim
  applies `providerHeadersFor(rule, url)` from
  `src/lib/playback/provider-declarations.ts` before every call. This mirrors
  `electron/streams.ts` exactly, so the declarations stay the only source of
  truth.
- Build a real `Response` from the bridge result so `.ok`, `.status`, `.text()`,
  `.json()` and `.headers.get()` keep working.
- Map `AbortSignal` to `http.cancel(id)`; keep the 6 s attempt / 45 s plan
  budgets from `PlaybackSession`.
- Set a normal browser `User-Agent` in the native layer.
- Because `Platform.streams` is present, `PlaybackSession` uses native lanes and
  never falls back to the iframe.

`measure.ts` uses range requests and timing. Expose `Range` and response headers
through the bridge, or disable measurement on mobile for v1 (it only ranks
lanes).

### 1.4 Provider capability matrix (build this first)

A dev-only screen (`#/dev/providers`, next to the existing `#/dev/ui`) that, for
a fixed title:

1. resolves each declared provider,
2. fetches the playlist, variant, first segment and AES key,
3. reports `bare / withReferer / status / latency / strategy used`.

Acceptance: **7/7 playable**. Do not build the player before this passes.

Desktop baseline (measured on 2026-12-04 with the real resolvers): 6 of 7
require the provider `Referer`; `vidnest.fun` works without it because it
proxies through its own Worker; `vsembed.ru` tokens carry `ip_cidr`; `settlar.io`
sits behind Cloudflare and returned a WAF page to a non-browser client. Re-run
the matrix on-device — native TLS stacks differ — and record the result in this
file.

### 1.5 SQLite, one schema

- Extract the SQL in `electron/repository.ts` into a shared pure module
  (`src/lib/db/sql.ts`) and keep the numbered migrations as the single schema
  history.
- The mobile adapter implements `Repository` from `src/lib/db/types.ts` and must
  pass `src/lib/db/repository.contract.test.ts`.
- Test the SQL against an in-process SQLite (WASM) in Vitest, and smoke-test the
  real plugin on a device. Do not mock the native bridge in unit tests; inject a
  fake bridge instead.
- Migrations are inlined by esbuild for Electron. In the renderer use Vite's
  `?raw` imports so the same `.sql` files ship to mobile.

### 1.6 Security and navigation hardening

`electron/navigation.ts` has no equivalent in a WebView; port every rule:

- deny all top-level navigation outside the app origin,
- deny `window.open` / popups,
- cancel downloads,
- keep `isAllowedExternalUrl` for `openExternal`,
- ship a CSP `<meta>` (or WebView-level policy) for the packaged origin.

### 1.7 Testing

- Keep the existing Vitest suite and `provider-declarations.test.ts` green.
- New adapter tests with a fake bridge; existing resolvers already have tests.
- Playwright still covers the web preview only. Add a manual device checklist per
  release: launch, browse, play each provider, resume, download subtitle,
  background/foreground, rotation.

---

## 2. iOS

### 2.1 Goal

An unsigned IPA built on GitHub Actions, signed on-device by each user with a
free Apple ID through SideStore, renewed every 7 days. All providers play in
Vela's player with no ads and no server.

### 2.2 Architecture

| Layer         | Choice                                                   |
| ------------- | -------------------------------------------------------- |
| Shell         | Capacitor `ios` (WKWebView, hash routing)                |
| Network       | URLSession via `VelaNative.http` (no CORS, full headers) |
| Player engine | `AVPlayer` + `AVAssetResourceLoaderDelegate`             |
| Player UI     | React chrome over a native `AVPlayerLayer`               |
| Storage       | SQLite via the shared schema                             |
| Secrets       | Keychain (fixed allowlist, unchanged)                    |
| Signing       | SideStore, free Apple ID, on-device                      |
| Distribution  | Unsigned IPA from CI, one file for everyone              |

### 2.3 Work breakdown

| #   | Milestone                      | Est.  | Acceptance                                            |
| --- | ------------------------------ | ----- | ----------------------------------------------------- |
| 0   | Add `ios`, build on CI         | 2–3 d | unsigned IPA installs on one device                   |
| 1   | HTTP bridge + provider matrix  | 2–3 d | **7/7 on an iPhone**                                  |
| 2   | Player engine                  | 4–6 d | HLS plays with provider headers; seek, resume, tracks |
| 3   | Vela player chrome over native | 3–4 d | existing chrome, controls, progress, next/prev        |
| 4   | SQLite + Keychain              | 2–3 d | contract suite passes; data survives re-signing       |
| 5   | SideStore onboarding ×3        | 1–2 d | three testers run it                                  |
| 6   | Guide + rollout                | 1 d   | 10 users unassisted                                   |

Total: **3–4 weeks part-time**.

### 2.4 CI (no Mac required)

- Runner `macos-latest`, Xcode, CocoaPods (`pod install`), `xcodebuild` with
  code signing disabled; package `Payload/*.app` into an `.ipa`.
- **No Apple credentials in CI.** The pipeline only builds; signing happens on
  each device.
- Private repo: ~200 effective macOS minutes/month (10× multiplier) → 10–20
  builds. One IPA serves everyone, so that is enough.
- Pin Xcode and CocoaPods versions and cache `Pods/`; uncontrolled toolchain
  drift is the usual CI failure here.

### 2.5 Player: AVPlayer + custom scheme

`AVPlayer` cannot attach `Referer` to segment requests. The supported approach:

- Give the asset a custom scheme and handle every request in
  `AVAssetResourceLoaderDelegate`: playlist, variant, segments, AES keys, byte
  ranges. Rewrite to `https` and add the provider headers.
- Cache playlists and keys briefly; stream segments through.
- Known cost: **AirPlay breaks** for custom-scheme assets because the receiver
  fetches the URL itself. Keep AirPlay off v1 and say so in the UI.
- Avoid `AVURLAssetHTTPHeaderFieldsKey`: undocumented and a review risk even for
  sideloading.
- Fallback for Cloudflare-hosted providers (`settlar.io`): a hidden `WKWebView`
  loads the provider page, a user script reads the resolved stream URL, then the
  native player takes over. On-device, no server.

### 2.6 Vela chrome over the native surface

- `AVPlayerLayer` sits in a native view below the transparent WKWebView; the
  React chrome from `src/features/title/player-dialog.tsx` renders above it.
- "Fullscreen" is the whole screen already; no `Element.requestFullscreen`
  dependency. Safe areas via `env(safe-area-inset-*)`.
- `NativePlayer`'s existing callbacks (`onProgress`, `onFatalError`,
  `onControlsVisibilityChange`, next/prev) become plugin events.
- Subtitles render natively (`AVPlayerItemLegibleOutput`); the chrome only toggles
  tracks. Online subtitle search is deferred.
- PiP is a native button that calls the plugin; no web API needed.

### 2.7 SideStore onboarding

Per device, once: pairing file (`jitterbugpair` + Apple device drivers), install
SideStore, enable Developer Mode, trust the certificate, sign the IPA with the
user's own Apple ID, install. Then every 7 days: open SideStore → Refresh (~2
minutes; data survives re-signing, deleting the app does not).

Constraints: 3 apps, 10 App IDs/week, no push or advanced entitlements. None of
these are needed.

### 2.8 Distribution and upgrade

- Host the IPA in a public "builds" repository (IPA only) or a direct link; a
  private repo's release assets are not reachable by friends.
- Upgrade path: same IPA → **TestFlight internal** (100 users, no beta review,
  90-day builds, no weekly refresh) once the $99 account exists. No code change.

### 2.9 Risks

| Risk                                   | Mitigation                                                                         |
| -------------------------------------- | ---------------------------------------------------------------------------------- |
| Free-ID 7-day expiry discourages users | Start with 3 testers; automate refresh reminders; budget the $99                   |
| Certificate revocation                 | Never share certs; each user signs with their own ID                               |
| Cloudflare blocks URLSession           | Hidden-WKWebView resolver per provider                                             |
| AirPlay absent                         | Communicate it; revisit with a header-injecting proxy only if it becomes a blocker |
| iOS background limits                  | No background work in v1                                                           |

### 2.10 Definition of done

7/7 providers play in Vela's player on a physical iPhone; no ads, popups or
redirects; progress and library survive a 7-day re-sign; three testers complete
the guide unaided.

---

## 3. Android

### 3.1 Goal

A self-signed APK, distributed by link, where every provider plays in Vela's
player with no ads. No store, no account, no expiry.

### 3.2 Architecture

| Layer         | Choice                                        |
| ------------- | --------------------------------------------- |
| Shell         | Capacitor `android` (WebView, hash routing)   |
| Network       | OkHttp via `VelaNative.http`                  |
| Player engine | `ExoPlayer` (HLS + DASH)                      |
| Player UI     | React chrome over a `TextureView` surface     |
| Storage       | SQLite via the shared schema                  |
| Secrets       | Android Keystore / EncryptedSharedPreferences |
| Signing       | Your own keystore                             |
| Distribution  | Signed APK by link                            |

### 3.3 Work breakdown

| #   | Milestone                      | Est.  | Acceptance                       |
| --- | ------------------------------ | ----- | -------------------------------- |
| 0   | Capacitor + renderer boots     | 1–2 d | catalogue and navigation work    |
| 1   | HTTP bridge + provider matrix  | 2–3 d | **7/7 on a device**              |
| 2   | ExoPlayer engine               | 3–4 d | HLS/DASH, quality, seek, resume  |
| 3   | Vela chrome over native        | 2–3 d | existing controls and progress   |
| 4   | SQLite + Keystore              | 2–3 d | contract suite passes            |
| 5   | Settings, update check, polish | 2 d   | full flow                        |
| 6   | Signing + distribution         | 0.5 d | APK installs on a friend's phone |

Total: **2–3 weeks part-time**.

### 3.4 Player: ExoPlayer + TextureView

- Use `PlayerView` with `surface_type="texture_view"` so the transparent WebView
  can render the chrome above the video. A `SurfaceView` punches through the
  window and will sit above the chrome instead.
- `DefaultHttpDataSource.Factory` with `setDefaultRequestProperties(headers)` for
  the provider `Referer`/`Origin` — no custom loader needed, unlike iOS.
- Fullscreen is the activity; lock or allow rotation natively.
- PiP via `PictureInPictureParams`; map the button through the plugin.
- Subtitles via `SubtitleView`; styling comes from the chrome's settings.

### 3.5 Cloudflare fallback

OkHttp may be treated like any non-browser client. If the matrix shows a WAF page
for a provider (`settlar.io` is the known candidate), fall back to a hidden
`WebView` that loads the provider page and extracts the stream URL by injected
JS. Keep this as an adapter strategy keyed by the matrix result, not as a
hardcoded provider list in the declarations.

### 3.6 Distribution and updates

- Generate a release keystore; **back it up**. The same key is required for
  in-place updates that preserve data.
- Publish the signed APK on any static link (a separate public "builds" repo
  works). Friends enable "install unknown apps"; Play Protect's warning is
  expected.
- Add a small version JSON check so the app can say "update available"; the
  install is still manual.
- Bump `versionCode` every build.

### 3.7 Risks

| Risk                              | Mitigation                                              |
| --------------------------------- | ------------------------------------------------------- |
| Play Protect warning alarms users | Write it in the guide; it is normal for sideloaded apps |
| Keystore lost                     | Back it up before the first release                     |
| OEM WebView differences           | Test on one Samsung and one stock-Android device        |
| Cloudflare blocks OkHttp          | Hidden-WebView resolver fallback                        |

### 3.8 Definition of done

7/7 providers play in Vela's player on a physical device; no ads or redirects;
library and progress survive an APK update; a non-technical friend installs from
the link unaided.

---

## 4. Repository changes

```
capacitor.config.ts
android/                              generated, plus the VelaNative plugin (Kotlin)
ios/                                  generated, plus the VelaNative plugin (Swift)
scripts/build-mobile.mjs              web build + cap sync
.github/workflows/android.yml         signed APK artifact
.github/workflows/ios.yml             unsigned IPA artifact
src/lib/platform/native/              Platform adapter + bridge bindings
src/lib/db/sql.ts                     SQL + migrations shared with Electron
src/features/dev/providers-screen.tsx provider matrix (dev only)
```

Native code lives outside `tsc` and ESLint; keep `pnpm check` green for the
TypeScript side. `package.json` gains `mobile:sync`, `mobile:android`,
`mobile:ios` scripts.

---

## 5. Provider strategy baseline

Measured on the desktop (2026-12-04). Re-measure on-device before trusting it.

| Provider      | Needs `Referer`                     | Notes                                                        |
| ------------- | ----------------------------------- | ------------------------------------------------------------ |
| vidnest.fun   | no                                  | proxies through its own Worker; CORS is provider-origin only |
| vidy.st       | playlist yes, segments inconsistent | retest per title                                             |
| vidsrc.pm     | yes (playlist + segments)           |                                                              |
| vidspark.to   | yes (playlist + segments + key)     | catalogue is partial                                         |
| vsembed.ru    | yes                                 | token carries `ip_cidr`; resolve must run on-device          |
| megaplay.buzz | yes (playlist + segments)           |                                                              |
| settlar.io    | unknown                             | Cloudflare WAF blocks non-browser clients                    |

The single most important consequence: **`vsembed.ru` proves the resolver must
run on the user's device**, not on a server, or its token will not match the
viewer's IP.

---

## 6. Testing and release gates

1. `pnpm check` stays green (renderer + Electron).
2. Provider matrix: 7/7 on a physical device, both platforms.
3. `repository.contract.test.ts` passes against the mobile adapter.
4. Manual checklist: launch, browse, play all 7, resume, rotate, background,
   subtitle, update.
5. Two friends install from the public link unaided.

---

## 7. Sequencing

| Week | Work                                                         |
| ---- | ------------------------------------------------------------ |
| 1    | Shared `VelaNative` + Capacitor + provider matrix on Android |
| 2    | ExoPlayer + Vela chrome + SQLite → signed APK for 3 testers  |
| 3    | iOS platform + CI + unsigned IPA                             |
| 4    | iOS HTTP bridge + AVPlayer + resource loader                 |
| 5    | SideStore for 3 devices; expand to 10                        |

Stop rule: if the provider matrix does not reach 7/7 on Android, do not start
iOS. The problem is in the resolution logic or the network stack, not the
platform.

## 8. Open items

- Measurement on mobile: keep `measureLadder` or disable for v1.
- Update channel: manual link vs in-app version check.
- Whether the mobile app shares the desktop `vela.db` format (export/import).
- Arabic RTL pass on the native player chrome.

## 9. Implementation log

Status: shared foundation, the Android shell, and the provider matrix gate are
green (2026-12-04). The on-device matrix measured **7/7**, native playback was
verified in the WebView player on a Galaxy S24 Ultra, and the ExoPlayer surface
now renders native video behind the React chrome. The engine seam and the
Thumbs Dock are the remaining player work.

Landed:

- **Capacitor 9 Android shell** (`capacitor.config.ts`, `android/`), hash
  routing unchanged, packaged over `https://localhost`.
- **`native` Platform kind** and `src/lib/platform/native/`; the desktop and web
  adapters are untouched. Detection uses Capacitor's injected global, so the
  web preview never loads the native bridge.
- **`VelaNative` contract** (`src/lib/platform/native/bridge.ts`) with HTTP,
  SQLite, Keystore secrets and app methods. The Android implementation is
  `VelaNativePlugin.java`; Java matches Capacitor's Android template and avoids
  a second language toolchain in the debug build.
- **Native fetch shim** (`native/http.ts`) applies
  `providerHeadersFor()` from the declarations, mirrors the Electron exempt
  hosts, maps `AbortSignal` to `http.cancel`, and returns real `Response`
  objects. Resolvers are unchanged.
- **One SQL repository** (`src/lib/db/sql.ts`) with the mobile migration
  registry (`src/lib/db/migrations.ts`, `?raw`). The contract suite now also
  runs a `Native bridge repository` adapter against in-process SQLite.
- **WebView hardening**: CSP meta for mobile builds, top-level navigation
  blocked outside `https://localhost`, downloads cancelled, popups, file and
  content access disabled (`MainActivity.java`).
- **Provider matrix** at `#/dev/providers`: general providers use a movie
  profile, anime-first providers use a series profile; each run probes bare /
  with-referer playlist, variant, first segment and AES key.
- **Build plumbing**: `pnpm mobile:sync` / `pnpm mobile:android`,
  `scripts/build-mobile.mjs`, and a debug APK assembles at
  `android/app/build/outputs/apk/debug/app-debug.apk`.
- **Interim WebView playback**: until ExoPlayer lands, the existing player uses
  hls.js's `FetchLoader` on native so segment requests also pass through the
  native HTTP bridge instead of CORS-bound XHR. The transmuxer worker is enabled
  through an emitted `hls.worker.js` asset; it performs no network I/O, so
  playlists and segments still use the bridge and its provider headers.
- **Online subtitles**: `createNativeSubtitles` reuses the shell-neutral
  `SubtitleProxy` over the bridge fetch. Wyzie works from the build key in
  `.env`; OpenSubtitles uses the key and account saved in the Android secret
  store. Both search Arabic first, validate download hosts and redirect hops,
  and reject archives. The bridge gained a `followRedirects` flag for that
  validation, and subtitle hosts are exempt from the active provider referer.
  Verified on device with Wyzie on `Fight Club`: online Arabic tracks were
  downloaded, parsed and rendered by the player. OpenSubtitles' live path needs
  a user key/account and was covered by unit tests instead. Mobile reads the
  keys through the encrypted bridge because the WebView is the app boundary;
  the Electron proxy still keeps them in the main process.
- **One player surface**: when `platform.streams` exists there is no provider
  iframe. Every server resolves into Vela's player; a failed resolution shows
  Vela's error card with Retry / Choose another server.
- **On-device matrix (SM-S928B, 2026-12-04): 7/7.** Vidy (18 lanes), Vidsrc (8),
  Vidspark, Vidnest (12), VsEmbed (2), MegaPlay (2), Settlar (2). Vidspark
  occasionally 403s the bare probe (rotated CDN), but passes with the provider
  referer. Playback with audio/video was verified end-to-end on Vidy
  (`Fight Club`, hls.js + `FetchLoader`, no iframe).
- **Main-thread budget (2026-12-04):** hls.js transmuxing, subtitle parsing and
  bridge base64 decoding now run in workers; the seek bar/clock own their time
  updates instead of re-rendering the player; embedded cue scans are O(active
  cues) rather than O(played cues). In a 20×-throttled Chromium run, 20 s of
  playback dropped from ~5.5 s of long-task time (inline transmux) to ~0.34 s.
  The bridge still serialises each segment through JSON/base64, so ExoPlayer
  remains the next real step.
- **Native surface spike (2026-12-04):** media3 1.11.1 with a `PlayerView`
  using `surface_type="texture_view"`, inserted below the Capacitor WebView.
  `VelaNative.player*` now owns open/close/play/pause/seek/volume/rate and
  emits position/ended/error events. While the surface is open the WebView and
  `html[data-native-surface]` are transparent; closing restores the opaque
  shell. Verified on the S24 Ultra: HLS (`x36xhzz`) and DASH (`bbb_30fps`)
  both play, HLS renegotiated 480p → 1080p on seek, pause and +10 s seek work,
  and close restores the page. Dev harness: `#/dev/native-surface`; device
  check: `scripts/mobile-native-surface.mjs`.
- **Native engine seam (2026-12-04):** `Platform.player` plus
  `useNativePlayback`; the Thumbs Dock and subtitle overlay read a
  `PlaybackClock` instead of a `<video>`. The dialog and app shell clear their
  paint through `html[data-native-surface]`. ExoPlayer receives the provider's
  per-host header rules resolved in TypeScript. Verified on the S24 Ultra:
  `Fight Club` via Vidy resumed at the saved position, pause/seek and the
  Thumbs Dock work over native video, and Arabic subtitle cues render from the
  native clock.
- **Native track selection (2026-12-04):** `VelaPlayer` emits `tracks` and
  `levels` events and applies ExoPlayer `TrackSelectionOverride`s for video,
  audio and text. A pinned quality is a video height (auto clears the override
  and returns to ABR). Embedded subtitles render through the existing React
  controller: `onCues` is bridged as `cues` events, the hook closes them into
  cue ranges so the offset still works, and the native `SubtitleView` stays
  hidden. Verified on the S24 Ultra with Apple's advanced HLS sample: six
  quality rungs, three audio tracks (Stereo AAC, 5.1, 5.1 E-AC-3), WebVTT and
  CEA-608 `English`/`English (CC)` tracks; 720p stays pinned, Auto returns to
  1080p, audio switches, cues render, and Off clears them. Harness controls
  are on `#/dev/native-surface`.
- **Player controls (2026-12-04):** the Thumbs Dock and desktop bar expose
  immediate hide (a tap restores the chrome without toggling playback), a
  fit/stretch/cover display mode persisted in `settings.playerDisplayMode`
  (ExoPlayer resize mode on Android, CSS `object-fit` elsewhere) and a rotate
  button backed by `Platform.setOrientation`. Closing the player releases the
  lock (`auto`). Verified on the S24 Ultra: hide set
  `data-native-controls=false` and a tap restored it; display cycled
  Fit → Stretch → Cover → Fit; rotate swapped the viewport 411×891 → 891×411
  and the app returned to portrait after close. Device gates:
  `scripts/mobile-native-tracks.mjs` (display + rotation) and
  `scripts/mobile-title-native.mjs` (hide + display + rotation on the real
  title player).

Next:

- Re-check server switching on hardware (Vidy → Vidsrc) and record it here; the
  last attempt was cut short when the app task was removed.
- PiP, lock-screen MediaSession and volume boost (`LoudnessEnhancer`) through
  the plugin.
- Signed release keystore, versionCode bump and the update manifest.
- On-device iOS acceptance (see below).

## 10. iOS implementation log

Status 2026-12-19: the iOS shell, Swift `VelaNative` bridge, AVPlayer engine and
unsigned-IPA CI are landed on `feature/ios-platform` (pushed to the public
`m0light/vela` repo; keep private-repo billing in mind — standard macOS runners
are free only on public repos without a payment method). The full Xcode build is
green, the unsigned IPA is installed on the owner's iPhone through Sideloadly
with a free Apple ID (`docs/ios-install.md`), and playback was verified on device.
Small screens move primary navigation into a bottom tab bar (`MobileNav`,
`app-header` keeps brand/search/profile below `md`).

Landed:

- **Capacitor 9 iOS (SPM)** (`ios/`, `@capacitor/ios` 9.0.0): `App.xcodeproj`
  target `App`, id `app.vela.mobile`, name CeeMax, iOS 16 minimum, no CocoaPods.
  `.nvmrc`/engine moved to Node 24 because the Capacitor 9 CLI requires it.
- **Swift `VelaNativePlugin`** (`ios/App/App/VelaNativePlugin.swift`): every
  `VelaNative` method (26 promise methods + listener channel). HTTPS-only HTTP
  via per-request ephemeral URLSession delegates with redirect control, limits
  and cancellation; SQLite3 in Application Support with WAL/foreign keys and
  typed rows; six-key Keychain allowlist; app methods; player forwarding. Player
  opens add the WKWebView User-Agent to the media headers.
- **AVPlayer engine** (`VelaPlayer.swift`, `VelaResourceLoader.swift`):
  `vela-https://` custom scheme mapped back to HTTPS by the resource loader,
  per-host/path provider header rules, Range proxying for segments/progressive
  files, full-body HLS playlist rewrite of absolute `https://` URLs back to the
  custom scheme, master-playlist level parsing. Player layer sits below the
  transparent WKWebView; events (`position`, `ended`, `error`, `tracks`,
  `levels`, `cues`) match `native-player-types.ts`. Tracks from media selection
  groups, cues from `AVPlayerItemLegibleOutput`, quality via bitrate cap,
  display modes, rate/volume, background pause, DASH rejected so
  `PlaybackSession` tries the next lane.
- **HLS segment proxy** (`VelaMediaProxyServer.swift`): AVPlayer rejects
  `AVAssetResourceLoader` responses for media segments (`-12881`/`-11800`), so
  the loader serves playlists/keys itself and redirects segments (302) to a
  loopback HTTP proxy that re-applies provider headers. `NSAllowsLocalNetworking`
  covers the loopback; accepted sockets are forced blocking after `accept` (they
  inherit `O_NONBLOCK` on iOS), verified on device after `fb959c0`.
- **Shell hardening** (`VelaViewController.swift`): registers the plugin before
  the page loads, replaces Capacitor's delegates so only app origins navigate
  (no Safari hand-off), blocks downloads and popups, disables link previews.
  Fullscreen hides the status bar and toggles the home indicator through
  Capacitor's `SystemBars` plugin (the base controller's
  `prefersHomeIndicatorAutoHidden` is non-open and cannot be overridden);
  rotation lock uses `supportedInterfaceOrientations` + `requestGeometryUpdate`.
- **CI** (`.github/workflows/ios.yml`, `scripts/build-ios-ipa.sh`): manual-dispatch
  macOS runner builds renderer with mobile CSP, `cap sync ios`, unsigned
  `xcodebuild`, packages `Payload/App.app` into `vela-ios-unsigned.ipa` and
  uploads artifact `vela-ios-unsigned-ipa`. Four build credentials come from
  repository secrets; none are Apple credentials. Run 50500406444 (2026-12-19)
  compiled the Swift binary and uploaded the 2.15 MB IPA.
- **Install guide** (`docs/ios-install.md`): SideStore one-time PC setup plus
  on-device refresh, Sideloadly USB fallback, friend/multi-device signing with
  each friend's own Apple ID, free-ID limits and the built-in-key sharing
  warning.

Next (remaining QA):

- `#/dev/providers` matrix on-device; seek/resume, tracks, cues with offset,
  display modes, rotation and background pause.
- SideStore 7-day refresh and Keychain persistence across relaunch.
