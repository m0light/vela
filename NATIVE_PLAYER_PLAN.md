# Native Player — Missing Feature Plan

> **Update (2026-11-30):** The original subtitle implementation, settings and
> provider pipeline were removed and rebuilt from scratch. The current player
> reads tracks embedded in the video and searches OpenSubtitles and Wyzie
> (Arabic first, English second). Subtitle-specific items below describe the
> previous system.
>
> **Update (2026-11-30):** Native playback now covers every licensed server:
> `vidy.st` (Vidy), `vidsrc.pm` (VidPrime), `vidspark.to` (Vidora),
> `vidnest.fun` (VidNest) and `vsembed.ru` (VsEmbed). Every provider exposes
> its full sub-server list in the native player's server menu: Vidsrc's eight
> VidPrime lanes (including HEVC DASH Prime), VidNest's twelve sub-servers,
> Vidy's eighteen servers and VsEmbed's two mirrors. VidSpark resolves a single
> source. The embedded iframe remains the fallback when a native resolution
> fails.

The native player currently covers the baseline: HLS playback through `hls.js`,
play/pause, seek, volume/mute, playback speed, quality selection, fullscreen,
external subtitles (OpenSubtitles + SRT→VTT + Arabic RTL), resume position, and
progress persistence. This plan covers everything a native player is normally
expected to have but Vela does not yet implement.

**Priorities**

| Priority | Meaning                                                                                   |
| -------- | ----------------------------------------------------------------------------------------- |
| P0       | Needed for the native player to feel complete; users will notice the absence immediately. |
| P1       | Strong parity with mainstream players; should land in the next pass.                      |
| P2       | Polish and power-user features.                                                           |
| P3       | Optional / speculative; needs a product decision or upstream capability.                  |

**Effort**

| Size | Rough scope                                                  |
| ---- | ------------------------------------------------------------ |
| S    | Under half a day, isolated component change.                 |
| M    | 1–2 days, touches player + settings or player + dialog.      |
| L    | 3–5 days, new subsystem, data model, or Electron capability. |

---

## Status snapshot

### Already implemented

- HLS via `hls.js`, native HLS fallback (Safari-style), fatal-error surface.
- Play/pause, click-to-play overlay, buffering state, retry button.
- Seek bar, current/total time, volume slider and mute.
- Speed menu (0.5×–2×), quality menu (auto + HLS levels).
- Fullscreen toggle via the player dialog and shell.
- Keyboard: `Space`/`K`, `←`/`→` (±10s), `↑`/`↓` (volume), `M`, `F`.
- Subtitle menu: provider tracks + OpenSubtitles search, language grouping,
  preferred language first, Arabic RTL cue size, SRT→VTT, legacy encodings.
- Resume from saved progress; progress written every 5s and on pause/unmount.
- Native-only fallback ladder: unsupported shell → iframe, resolve timeout →
  iframe, fatal playback error → iframe.

### Known gaps confirmed in code

- `settings.autoplayNext` and `settings.preferredQuality` are stored but marked
  “no effect in this build” in Settings.
- Player state (volume, rate, quality) resets on every mount.
- No next/previous episode flow, no end-of-episode screen.
- No audio-track selection, no subtitle auto-selection or offset.
- No sleep timer, PiP, media keys, stats overlay, or “still watching” guard.
- Controls never auto-hide.

---

## Progress

Phase 1 (P0) is implemented:

- [x] Autoplay next episode with a 10-second Up Next overlay, plus manual
      “Play next” when autoplay is disabled.
- [x] Previous/next episode buttons and the `N` shortcut inside the player.
- [x] Volume, mute, playback speed, and quality persist across episodes and
      restarts.
- [x] Controls auto-hide after 3 seconds of playback and return on input.
- [x] Optional automatic subtitle selection for the preferred language.
- [x] Audio-track menu for multi-audio HLS streams.
- [x] `preferredQuality` and `autoplayNext` are now real settings, and
      `autoSelectSubtitles` was added next to them.

Known Phase 1 limitation: the episode chain is built from the current season,
so the last episode of a season stops at the boundary instead of loading the
next season. Extending the chain is part of a follow-up.

Phase 2 (P1) is implemented:

- [x] Fatal playback errors re-resolve once and resume at the reported position;
      network errors retry with exponential backoff and media errors self-heal
      twice before giving up.
- [x] Seek feedback, buffered ranges, hover timestamp, and double-click
      fullscreen.
- [x] Expanded shortcuts (`J/L`, `Shift+←/→`, `0–9`, `,/.`, `C`, `< >`, `P/N`,
      `?`) with an in-player shortcut sheet.
- [x] Picture-in-Picture with enter/leave state.
- [x] Media Session metadata, OS media keys, and transport handlers.
- [x] Subtitle delay in 100 ms steps, applied by rewriting WebVTT cue timings,
      with `Z`/`X` shortcuts (and `Shift+Z`/`Shift+X` for one-second steps).
- [x] The last subtitle track is restored on the next episode, with the
      preferred-language auto-select as a fallback.
- [x] Subtitle filter, explicit “Search again”, failure reasons, and local
      `.srt`/`.vtt` upload with language detection.
- [x] Accessibility pass: polite status announcements, range value text, menu
      roles, and Escape closing the topmost layer first.

Known Phase 2 limitation: “manual search” is filter + local upload rather than
an online title/year query, because the public addon only exposes IMDb routes.

Phase 3 (P2) is implemented:

- [x] Custom cue renderer with colour, background, font, edge, continuous size
      and position sliders, and Arabic/Hebrew/Persian/Urdu RTL handling; the
      native track remains as a hidden accessibility fallback.
- [x] Dual subtitles: a second track renders above the primary one and is
      restored independently on the next episode.
- [x] Playback stats overlay (`Shift+S`, or Quality → Playback stats).
- [x] “Still watching?” prompt after two hours of continuous playback.
- [x] Volume boost up to 200% (Settings and `Shift+↑/↓`) and optional muting
      when the app loses focus.
- [x] Sleep timer with 15/30/45/60/90-minute options and “End of this episode”,
      shared with the dialog so it survives episode switches.
- [x] Screenshot of the current frame via the Quality menu.
- [x] A–B loop with `[`, `]`, `Shift+[`, seek-bar markers, and a badge.
- [x] IndexedDB subtitle cache with a 30-day TTL, 20 MB cap, and a clear button
      in Settings → Data.
- [x] Next-episode preload after 80% progress, consumed without a loading flash.
- [x] Touch gestures: swipe to seek, vertical swipe for volume, double-tap
      edges to skip, double-tap centre for fullscreen.

Known Phase 3 limitations: the still-watching guard uses continuous playback
time only (no three-episode counter), and screenshots download through the
browser rather than opening a native save dialog.

Phase 4 (P3) is partly implemented:

- [x] `vidsrc.pm` native playback through the VidPrime API: HLS lane list,
      automatic fallback chain, per-title lane memory, and scoped
      `Origin`/`Referer` + CORS handling in the Electron shell.
- [x] `vidspark.to` native playback through its Vidora API, including AES-128
      HLS and provider-origin header/CORS handling.
- [x] `vidnest.fun` native playback through the encrypted VidNest API, with
      Beta and Lamda HLS lanes.
- [x] `vsembed.ru` native playback through its signed wrapper, Stellar player
      token chain and token-stamped `/pli/` HLS manifests, with both mirrors
      selectable.
- [x] Mapped every provider sub-server into the native player's server menu,
      including VidPrime's HEVC DASH lane via dash.js and VidNest's proxied
      HLS/file lanes.
- [ ] Casting, chapters and thumbnail seek previews.

---

## P0 — Complete the core experience

### 1. Autoplay next episode + Up Next overlay

**Why:** Every streaming app continues a series automatically. The setting
exists and is exposed as unsupported; a native player that stops dead at the
credits feels broken for TV.

**Plan**

1. Give `PlayerButton` an optional `next` descriptor:
   `{ request: NativePlaybackRequest; label: string; stillPath?: string }`.
   `SeasonsSection` builds it from the next episode in the current season
   (and the first episode of the next season at a boundary).
2. `PlayerDialog` gets an internal `activeRequest` state instead of reading the
   prop through a ref. On `onEnded`, if `autoplayNext` is on, show an overlay
   with a 10-second countdown, episode still, and “Play now / Cancel”.
3. On countdown completion, set `activeRequest` to the next request and
   re-resolve **without unmounting the dialog**. Keep the Vidy referer active
   for the whole dialog lifetime; clear it only on close/fallback.
4. Persist the new episode's progress through a callback supplied by the
   parent list (`onNextProgress`), or lift `useNativeProgress` into the dialog
   so it can target whichever `activeRequest` is playing.
5. Respect `settings.autoplayNext = false`: show a static “Up next” card with a
   play button instead of a countdown.
6. Remove the “no effect in this build” treatment for the setting.

**Files:** `player-dialog.tsx`, `native-player.tsx`, `seasons-section.tsx`,
`title-hero.tsx`, `use-native-progress.ts`, `lib/strings.ts`,
`settings-screen.tsx`.

**Acceptance:** Finishing an episode either starts the next one after the
countdown or shows a non-counting Up Next card, with no iframe flash and no
referer being dropped between resolutions.

**Effort:** M.

---

### 2. Previous / next episode controls inside the player

**Why:** Binge-watching needs episode navigation without closing the player and
hunting in the list.

**Plan**

1. Extend the player context with `previous?: PlayerEpisodeRef` and
   `next?: PlayerEpisodeRef` rather than a single next item.
2. Add `SkipBack`/`SkipForward`-style episode buttons to the player control bar,
   visible only when the corresponding ref exists and labelled with `SxEy`.
3. Route both through the same `activeRequest` switch used by autoplay.
4. Add hotkeys `N` (next) and `P` (previous) and list them in the hotkey help
   (see item 10).

**Files:** `native-player.tsx`, `player-dialog.tsx`, `seasons-section.tsx`.

**Acceptance:** In a season, next/previous switch episodes in place and
preserve fullscreen; at the first/last episode the unavailable button is
hidden.

**Effort:** S–M.

---

### 3. Persist player preferences (volume, mute, speed, quality)

**Why:** Users set volume and 1.25× once, not once per episode.

**Plan**

1. Add to `settingsSchema`:
   `playerVolume` (0–1, default 1), `playerMuted` (default false),
   `playerRate` (enum, default 1), `playerQuality` (`auto` or height, default
   inherits `preferredQuality`).
2. Initialise `NativePlayer` state from settings on mount.
3. Write back debounced (≈500 ms) on change, via the existing `useSettings`
   update path; volume changes fire often, so coalesce.
4. Use `preferredQuality` only as the initial quality for titles without a
   saved choice. Map the setting (`1080p`) to the closest HLS level at
   `MANIFEST_PARSED`; keep `auto` = `currentLevel = -1`.
5. Remove the “no effect in this build” treatment for `preferredQuality`.

**Files:** `lib/settings/schema.ts`, `native-player.tsx`,
`settings-screen.tsx`, `lib/strings.ts`.

**Acceptance:** Reloading the app or opening another title restores volume,
mute, speed, and quality; choosing a quality that does not exist falls back to
auto without an error.

**Effort:** S–M.

---

### 4. Auto-hiding controls and cursor

**Why:** Controls permanently cover the bottom of the picture and are the most
obvious difference from a real player.

**Plan**

1. Track `controlsVisible` in `NativePlayer`. Reveal on pointer move, key press,
   menu open, pause, focus, or buffering.
2. Hide after ~3 s of no input **only while playing** and only when no menu is
   open and focus is not inside the control bar.
3. Hide the cursor with `cursor-none` while hidden; restore immediately on move.
4. Fade the gradient/chrome with a short opacity transition and keep controls
   focusable via keyboard by revealing them on `focusin`.
5. Keep the seek bar and buttons in the DOM (no unmount) so screen readers and
   tab order stay stable.

**Files:** `native-player.tsx`.

**Acceptance:** During playback the chrome disappears after 3 s; any mouse move,
key press, or pause brings it back; nothing hides while a menu is open.

**Effort:** S.

---

### 5. Auto-select the preferred subtitle language (opt-in)

**Why:** Arabic viewers currently have to open the menu and pick a track for
every episode, even though the preference exists.

**Plan**

1. Add `autoSelectSubtitles` (default `false` so existing behaviour is
   preserved) next to `subtitleLanguage` in Settings.
2. After external options resolve, if enabled and no track is active, select
   the best candidate for `subtitleLanguage`:
   preferred provider track → preferred OpenSubtitles track → first match.
3. Remember the exact selection for the session so switching episodes keeps the
   same source/language when available.
4. Surface “Subtitles · Arabic” in the menu trigger tooltip and keep the “Off”
   row as the explicit escape hatch.

**Files:** `lib/settings/schema.ts`, `native-player.tsx`,
`settings-screen.tsx`, `lib/strings.ts`, `lib/playback/subtitles.ts`.

**Acceptance:** With the setting on, an Arabic track is active shortly after
playback starts; turning it off leaves subtitles off until chosen manually.

**Effort:** S–M.

---

### 6. Audio track selection

**Why:** Multi-audio HLS releases are common (original + dub). There is no way
to switch today.

**Plan**

1. Read `hls.audioTracks` after `MANIFEST_PARSED`; expose
   `{ id, name, lang }[]` and the active index.
2. Subscribe to `AUDIO_TRACKS_UPDATED` / `AUDIO_TRACK_SWITCHED` and add an
   `AudioLines` menu next to the quality menu.
3. Set `hls.audioTrack = index`; label tracks with `name` or language label,
   and mark the default.
4. For native-HLS fallback, use `video.audioTracks` when available and hide the
   menu otherwise.
5. Persist the chosen language where possible (`audioLanguage` setting) and
   re-apply by language match, not by index, since indices vary per title.

**Files:** `native-player.tsx`, `lib/settings/schema.ts`, `lib/strings.ts`.

**Acceptance:** A multi-audio stream lists its tracks and switches audio without
restarting playback; single-audio streams show no audio menu.

**Effort:** M.

---

## P1 — Parity with mainstream players

### 7. Buffering/error recovery that keeps the position

**Why:** A transient CDN failure currently drops the user to the ad-laden
iframe, losing the native experience mid-film.

**Plan**

1. On fatal HLS error, attempt one full re-resolve (same lane order) before
   falling back. Report `lastPositionSeconds` from the player to
   `PlayerDialog`.
2. On re-resolve success, mount the new stream with
   `startAtSeconds = lastPositionSeconds`; show “Reconnecting…” instead of the
   failed screen.
3. Retry media errors with `recoverMediaError()` twice, then re-resolve.
4. Keep network retries (`startLoad()`) but add exponential backoff and a
   visible “Network trouble, retrying…” state.
5. Only fall back to the iframe after the re-resolve attempt fails, and say so
   in the footer.

**Files:** `native-player.tsx`, `player-dialog.tsx`, `lib/playback/vidy.ts`.

**Acceptance:** Killing the network mid-playback for a few seconds either
resumes natively or re-resolves once; position is preserved in both cases.

**Effort:** M.

---

### 8. Seek feedback, buffered ranges, and hover time

**Why:** Without feedback, arrow-key seeking is invisible; without buffered
ranges, users cannot tell what is seekable.

**Plan**

1. Show a transient centred pill on seek: `−10s → 12:34` / `+10s → 12:44`,
   fading after ~800 ms.
2. Render `video.buffered` ranges as a lighter layer under the played portion
   of the seek bar; recompute on `progress` and `timeupdate`.
3. Show a hover tooltip with the target timestamp above the scrubber, clamped
   to duration; use `pointermove` on the track, not the thumb.
4. Add `aria-valuetext` to the range input (`12 minutes 34 seconds of 45
minutes`).
5. Add double-click-to-fullscreen on the video surface.

**Files:** `native-player.tsx`, `lib/strings.ts`.

**Acceptance:** Seeking shows the delta and destination; buffered ranges are
visible and update; hover shows a timestamp; double-click toggles fullscreen.

**Effort:** S–M.

---

### 9. Expanded keyboard shortcuts + help overlay

**Why:** Power users expect YouTube/VLC-style keys and a discoverable list.

**Plan**

1. Add: `J`/`L` (±10s), `←`/`→` (5s), `Shift+←`/`Shift+→` (±30s), `0–9`
   (seek to %), `,`/`.` (step frame ≈ 1/24s while paused), `C` (cycle
   subtitles), `<`/`>` (speed), `N`/`P` (next/previous episode, item 2),
   `Shift+F` (fullscreen), `?` (help).
2. Guard all handlers against inputs, buttons, contenteditable, and modifier
   keys as the current handler does.
3. Add a `?` overlay listing shortcuts, dismissible with `Esc`/click, rendered
   above the controls and inside the dialog's portal.

**Files:** `native-player.tsx`, `lib/strings.ts`.

**Acceptance:** Every shortcut in the overlay works; no shortcut fires while
typing in an input or while a menu button is focused.

**Effort:** S–M.

---

### 10. Picture-in-Picture

**Why:** Standard for desktop playback; users expect to keep watching while
browsing elsewhere.

**Plan**

1. Add a PiP button, enabled only when
   `document.pictureInPictureEnabled && !video.disablePictureInPicture`.
2. Call `requestPictureInPicture()`; sync button state from
   `enterpictureinpicture` / `leavepictureinpicture`.
3. Exit PiP when the dialog closes or playback ends.
4. Keep native progress reporting running while in PiP (the video element stays
   alive).
5. On Electron, confirm PiP is allowed by the window; if not, hide the button
   rather than fail.

**Files:** `native-player.tsx`, `electron/window.ts` (only if a flag is needed).

**Acceptance:** The button enters/leaves PiP, state stays correct, and closing
the dialog exits PiP.

**Effort:** S.

---

### 11. Media Session (OS media keys + now-playing)

**Why:** Hardware media keys and the Windows media overlay currently do nothing
while a film plays.

**Plan**

1. On stream start, set `navigator.mediaSession.metadata` with title, show
   name/season/episode, and poster artwork.
2. Register `play`, `pause`, `seekbackward`, `seekforward`, `seekto`,
   `nexttrack`, `previoustrack` handlers (next/previous only when available).
3. Update `setPositionState` on time updates and on rate/seek changes.
4. Clear metadata/handlers when the dialog closes.

**Files:** `native-player.tsx`.

**Acceptance:** Media keys pause/seek/advance episodes; the OS overlay shows
the right title and artwork.

**Effort:** S–M.

---

### 12. Subtitle delay / sync adjustment

**Why:** External subtitle files are frequently off by a second or two,
especially for releases with different framerates.

**Plan**

1. Add `subtitleOffsetMs` state (−30 s…+30 s, 100 ms steps) in the subtitle
   menu, persisted for the session.
2. Shift timestamps while converting: parse VTT cue timings, add the offset,
   clamp at 0, and regenerate the blob. Rebuild lazily when the offset changes
   (debounce slider input).
3. Show “−1.2s / +0.4s” next to the active track; a reset button returns to 0.
4. Keep the source VTT cached in memory so adjustments do not re-download.

**Files:** `lib/playback/subtitles.ts` (timestamp shift helper),
`native-player.tsx`, `lib/strings.ts`.

**Acceptance:** Changing the offset shifts cues immediately on the current
track without a network request; reset restores the authored timing.

**Effort:** M.

---

### 13. Remember and auto-restore the last subtitle track

**Why:** Choosing the same Arabic release every episode is repetitive even with
item 5, because the file list changes per episode.

**Plan**

1. Store `{ lang, source, label }` of the last successful selection per
   profile (settings or a small `player_preferences` table).
2. On the next episode, prefer, in order: same provider track id → same
   language + source → same language → off.
3. Do not persist “Off” unless the user explicitly turned subtitles off with
   auto-select enabled; treat off as a session choice.
4. Show a subtle “Restored Arabic subtitles” hint in the menu.

**Files:** `native-player.tsx`, `player-dialog.tsx`, `lib/settings/schema.ts`
or `lib/db/*`.

**Acceptance:** Picking an Arabic OpenSubtitles file on E1 makes E2 pick an
Arabic file automatically; a different language is not overridden.

**Effort:** S–M.

---

### 14. Manual subtitle search and retry

**Why:** OpenSubtitles lookups fail silently today; when the wrong file is
picked or nothing matches, there is no recovery path.

**Plan**

1. Add a search field in the subtitle menu that queries the addon by title/year
   (the addon's `/subtitles/...` routes need an IMDb id; use TMDB
   `external_ids` to fill it when `imdbId` is missing).
2. Add an explicit “Search again” row and an empty state with the reason
   (no IMDb id / no results / network error) instead of one generic message.
3. Let the user upload a local `.srt`/`.vtt` file as a fallback
   (`<input type="file">`), decode it with the existing encoding logic.
4. Keep the search cancellable and debounce it.

**Files:** `lib/playback/subtitles.ts`, `native-player.tsx`,
`lib/api/tmdb/*`, `lib/strings.ts`.

**Acceptance:** A title with no provider subtitles can still get a track via
manual search or a local file, and failure states say why.

**Effort:** M.

---

### 15. Accessibility pass

**Why:** The player is mouse-first; screen readers and keyboard-only users get
incomplete feedback.

**Plan**

1. Announce state changes with `aria-live="polite"`: buffering, playing,
   paused, failed, subtitles on/off, episode changed.
2. Give every control a stable accessible name, `aria-pressed`/`aria-expanded`
   where relevant, and a visible focus ring (already partially present).
3. Set `aria-valuetext` on seek/volume ranges (item 8).
4. Ensure the dialog traps focus (Radix already does) and that `Esc` closes
   menus before the dialog.
5. Respect `prefers-reduced-motion` for fades/countdowns and the existing
   `reduceMotion` setting.

**Files:** `native-player.tsx`, `player-dialog.tsx`.

**Acceptance:** Keyboard-only navigation reaches every control; a screen reader
announces playback and subtitle state; `Esc` closes the topmost layer first.

**Effort:** M.

---

## P2 — Polish and power features

### 16. Subtitle appearance controls

**Why:** Size is configurable, but colour, background, font, edge, and position
are not. Native `::cue` styling is limited across engines.

**Plan**

1. Add settings: text colour, background opacity, font family/size, edge
   style, and bottom offset.
2. Implement a custom cue renderer: parse the selected VTT, drive a positioned
   overlay from `cuechange`, and keep the `<track>` in `hidden` mode for
   accessibility/metadata.
3. Apply RTL direction per cue language (Arabic/Hebrew/Persian/Urdu) and keep
   line wrapping above the control bar.
4. Fall back to `::cue` CSS if custom rendering is disabled.
5. Reuse the renderer for dual subtitles (item 17).

**Files:** new `native-player-cues.tsx`, `lib/playback/subtitles.ts`,
`lib/settings/schema.ts`, `settings-screen.tsx`.

**Acceptance:** Appearance changes apply live to Arabic and Latin cues; cues
never overlap the controls; keyboard focus is unaffected.

**Effort:** L.

---

### 17. Dual subtitles

**Why:** Language learners and mixed-language households often want two tracks.

**Plan**

1. Allow a secondary subtitle selection from the same menu (“Second subtitle”).
2. Fetch and convert the second track independently; render it above the
   primary cue with a smaller size and distinct style.
3. Remember the secondary language independently.
4. Disable in-band HLS tracks while either custom layer is active.

**Files:** `native-player.tsx`, `native-player-cues.tsx`,
`lib/playback/subtitles.ts`, `lib/strings.ts`.

**Acceptance:** Two tracks render simultaneously without flicker; turning either
off leaves the other intact.

**Effort:** M (after 16).

---

### 18. Stats-for-nerds overlay

**Why:** Debugging buffering/quality complaints is guesswork without bitrate,
level, and dropped-frame data.

**Plan**

1. Toggle with `Shift+S` or a menu row.
2. Show: active level (resolution/bitrate), estimated bandwidth, buffer length,
   dropped/total frames (`getVideoPlaybackQuality`), `readyState`, and current
   host.
3. Update once per second while visible; hide by default.

**Files:** `native-player.tsx`, `lib/strings.ts`.

**Acceptance:** Overlay reflects live HLS stats and disappears on toggle.

**Effort:** S.

---

### 19. “Are you still watching?”

**Why:** Autoplay can run for hours unattended; a pause prompt saves bandwidth
and avoids polluting progress history.

**Plan**

1. Start an idle timer after ~2 hours of continuous playback or 3 autoplayed
   episodes.
2. Pause and show a modal inside the dialog: “Still watching?” with
   Continue / Stop. Reset the timer on any input.
3. On Stop, persist progress and close the dialog.

**Files:** `native-player.tsx` or `player-dialog.tsx`, `lib/strings.ts`.

**Acceptance:** The prompt appears on the configured threshold, pauses playback,
and resets after Continue.

**Effort:** S–M.

---

### 20. Volume boost and focus behaviour

**Why:** Quiet dialogue is a common complaint; quieting playback when the app
loses focus is a courtesy option.

**Plan**

1. Add `volumeBoost` (100–200%) implemented with a Web Audio
   `GainNode` connected to the video element, with a limiter to avoid clipping.
2. Add `muteWhenUnfocused` (default off), pausing/muting on `blur` and
   restoring on `focus`.
3. Show boost in the volume popover with a reset.

**Files:** `native-player.tsx`, `lib/settings/schema.ts`.

**Acceptance:** Boost raises loudness without distortion at 150%; focus mute
restores the prior state on return.

**Effort:** M.

---

### 21. Sleep timer

**Why:** Common “watch in bed” control, trivial to add once playback state is
centralised.

**Plan**

1. Add a timer menu: 15/30/45/60/90 min and “End of episode”.
2. On expiry, pause and show “Sleep timer ended”; do not auto-advance.
3. Display the remaining time on the trigger button.
4. Clear on dialog close.

**Files:** `native-player.tsx`, `lib/strings.ts`.

**Acceptance:** Playback pauses at the chosen time; the timer survives seeks and
menu changes but not dialog close.

**Effort:** S.

---

### 22. Screenshot / frame capture

**Why:** Users share stills; also useful for bug reports.

**Plan**

1. Draw the current frame to an `OffscreenCanvas`/`<canvas>`
   (`drawImage(video, …)`), respecting the video's intrinsic size.
2. Offer “Copy image” and “Save image”. In Electron, route saving through a
   narrow IPC `player:save-screenshot` that opens a save dialog and writes a
   PNG; in the web preview, fall back to a download link.
3. Disable capture for cross-origin content without CORS; explain why instead
   of producing a black frame.

**Files:** `native-player.tsx`, `electron/ipc.ts`, `lib/platform/types.ts`.

**Acceptance:** A non-black PNG is produced locally; the web path downloads a
file; failure is explained.

**Effort:** M.

---

### 23. A–B loop

**Why:** Niche but expected in a serious player; useful for study and clips.

**Plan**

1. `[` sets point A, `]` sets point B, `Shift+[` clears.
2. On `timeupdate`, if B is set and `currentTime >= B`, seek to A.
3. Render A/B markers on the seek bar and a small “A–B” badge.
4. Clear loop when the stream changes.

**Files:** `native-player.tsx`, `lib/strings.ts`.

**Acceptance:** Playback loops between A and B; markers are visible and clear
correctly.

**Effort:** S.

---

### 24. Subtitle caching

**Why:** Re-downloading the same file when toggling tracks or reopening an
episode wastes time and can fail offline.

**Plan**

1. Cache fetched/decoded VTT in IndexedDB keyed by subtitle URL + offset,
   with a size cap and 30-day TTL.
2. Read through the cache before network; fall back to network on miss.
3. Clear from Settings alongside the existing cache controls.
4. Do not cache across profiles for private browsing expectations; scope by
   profile if the app treats subtitles as profile data.

**Files:** `lib/playback/subtitles.ts`, new `lib/playback/subtitle-cache.ts`,
`settings-screen.tsx`.

**Acceptance:** Toggling a previously used track is instant and works without
network; cache can be cleared.

**Effort:** M.

---

### 25. Preload the next episode

**Why:** The Up Next switch currently waits for a full resolve; pre-resolving
makes it instant.

**Plan**

1. When the current episode passes ~80%, resolve the next request in the
   background (same lane, reusing the referer).
2. Validate the result and stash it in `PlayerDialog` state.
3. Use the pre-resolved stream on switch; discard if the user closes the dialog
   or changes servers.
4. Cap concurrency to one preload and cancel on unmount.

**Files:** `player-dialog.tsx`, `lib/playback/vidy.ts`.

**Acceptance:** Autoplay-next starts within ~1 s after the credits on a warm
connection; no extra requests fire when autoplay is disabled.

**Effort:** M.

---

### 26. Touch and trackpad gestures

**Why:** The web preview and touchscreen laptops have no gesture layer; only
click-to-play works.

**Plan**

1. Double-tap left/right thirds to seek ±10 s with a ripple indicator.
2. Horizontal drag on the video to scrub, vertical drag on the right edge for
   volume.
3. Single tap toggles chrome; long-press opens the menu.
4. Make gestures opt-in on pointer type (`pointer: coarse`) so desktop mouse
   behaviour does not change.

**Files:** `native-player.tsx`.

**Acceptance:** On a touch device, double-tap seek and vertical volume work; on
desktop, existing mouse behaviour is unchanged.

**Effort:** M.

---

## P3 — Optional / needs a decision

### 27. Skip intro / skip credits

**Why:** Standard on Netflix/Prime; requires marker data Vela does not have.

**Plan**

1. Add a `markers` table keyed by `(tmdbId, season, episode)` with
   `introStart/End` and `creditsStart`.
2. Source markers in priority order: a community API (e.g. IntroDB/TheIntroDB,
   subject to licensing/ToS), manual user entry, then no markers.
3. Show “Skip intro” / “Skip credits” buttons within the window; `S` triggers
   the visible one.
4. Never guess from runtime heuristics without labelling them as approximate.

**Files:** new `lib/db/markers.ts`, migration, `native-player.tsx`,
`lib/playback/markers.ts`.

**Acceptance:** When markers exist, the skip button appears only in-window and
seeking lands on the marker end; without markers nothing changes.

**Effort:** L.

---

### 28. Native playback for more servers

**Status:** Complete for the current server list. `vidsrc.pm`, `vidy.st`,
`vidspark.to`, `vidnest.fun` and `vsembed.ru` all use the native player when the
shell can resolve their stream. The server menu mirrors each provider's own
sub-server list; sources that are temporarily down or use an unsupported
transport still fall back cleanly.

**Why:** Every iframe server is ad-heavy. Native playback keeps Vela's controls
and avoids the embedded player's ads and overlays.

**Implemented**

1. [x] Researched every remaining server: VsEmbed resolves without a browser
       session through its signed wrapper and Stellar player token chain.
2. [x] Added a resolver behind the shared provider registry for each server.
3. [x] Extended Electron referer injection with host/path overrides; VsEmbed
       needs different headers for its wrapper, Stellar landing page, player and
       stream hosts.
4. [x] Verified playback end-to-end for every server and kept the iframe
       fallback.
5. [x] Updated `NATIVE_EMBED_HOSTS` and the server picker badge.

**Files:** `lib/playback/*`, `electron/streams.ts`, `lib/utils/vidlink.ts`.

**Acceptance:** Each newly native server plays an episode with Vela controls
and falls back cleanly when resolution fails.

**Effort:** L per server; start with a one-day feasibility report.

---

### 29. Casting (Chromecast / AirPlay)

**Why:** Asked for by living-room users, but Electron cannot use the browser
Cast SDK without shipping a receiver-compatible page.

**Plan**

1. Decide whether this is in scope for a desktop-first app.
2. If yes: evaluate the Cast SDK's Electron support and AirPlay availability on
   macOS; otherwise document the limitation in the player info panel.
3. Prefer “Open in browser” as the current escape hatch until then.

**Acceptance:** Either a working cast target picker on supported platforms or an
explicit, documented omission.

**Effort:** L / research.

---

### 30. Chapters and thumbnail seek previews

**Why:** Nice-to-have; neither Vidy manifests nor the current UI supply chapter
data or sprite sheets.

**Plan**

1. Add chapter support only if a metadata source is chosen (TMDB has no
   chapters; provider manifests do not expose them).
2. For thumbnails, generate sprites offline from the stream (expensive) or use
   a provider preview API if one exists.
3. Keep `BIF`/sprite parsing isolated behind a `SeekPreviewProvider` interface
   so the player does not depend on a vendor.

**Acceptance:** Chapters appear only when a real source exists; no synthetic
placeholder data.

**Effort:** L / speculative.

---

## Cross-cutting work

### Architecture

- **Player context object.** Right now `NativePlayer` receives flat props and
  `PlayerDialog` owns resolution. Introduce a `PlayerSession` value
  (`stream`, `episodeRef`, `next`, `previous`, `startAt`, `progressTarget`) so
  episode switching, autoplay, preloading, and progress all share one model
  instead of threading more props.
- **Single source of truth for preferences.** Volume/rate/quality/subtitle
  choices should live in settings (or a profile-scoped preferences row), not in
  component state.
- **Warm referer lifetime.** Tie the Vidy referer to the dialog session, not to
  a single resolve, so episode switches and reconnects never race a cleared
  header.
- **Error taxonomy.** Distinguish `network`, `media`, `manifest`, `decode`,
  `unsupported`, and `resolve` failures so the UI can choose retry vs
  re-resolve vs iframe fallback.

### Testing

- Unit: VTT offset/shift, audio-track mapping, preferred-quality matching,
  autoplay-next selection (season boundary), subtitle choice ranking.
- Component (Vitest + Testing Library): autohide timing with fake timers,
  keyboard shortcuts, settings persistence debounce, countdown cancel.
- Electron (Playwright): play → seek → next episode → fullscreen → close;
  killing the network then recovering; PiP enter/leave.
- Manual matrix per phase: movie, TV episode mid-season, season finale,
  multi-audio stream, Arabic subtitles, no-IMDb title.

### Telemetry / diagnostics

- Log only failure categories and timings (resolve ms, first-frame ms, rebuffer
  count) at debug level; never log stream URLs, tokens, or subtitle contents.
- Keep “Open in browser” available as the final fallback in every failure state.

---

## Suggested delivery order

1. **Phase 1 (P0):** persist preferences → auto-hide controls → preferred
   quality → autoplay next → prev/next → subtitle auto-select → audio tracks.
2. **Phase 2 (P1):** reconnect/resume → seek/buffer feedback → shortcuts/help →
   PiP → media session → subtitle delay → remember track → manual subtitle
   search → accessibility.
3. **Phase 3 (P2):** custom cue rendering/appearance → dual subtitles → stats →
   still-watching → volume boost → sleep timer → screenshots → A–B loop →
   subtitle cache → preload next → touch gestures.
4. **Phase 4 (P3):** skip intro (after marker source decision), additional
   native servers (feasibility first), casting decision, chapters/previews.

Each item should ship with its tests and remove the corresponding “no effect in
this build” marker in Settings.
