# Desktop Native Player — UX & UI Design

**Date:** 2026-12-07
**Status:** Draft for approval
**Scope:** The desktop presentation of the native player: dialog header, transport bar, menus, subtitle picker, episode/source panel, loading and error stages, and the mouse/keyboard interaction model. Mobile receives the improvements that fit its deck: the source name in the header, the shared source panel states, and pinned subtitle offset/appearance access.

## 1. Intent

The desktop player works, but it is hard to use. Every action is an unlabeled icon, advanced tools sit beside primary ones, the subtitle controls are below a 20-row list, and several interactions contradict what the chrome suggests: Escape closes the film instead of the open sheet, the first click pauses instead of revealing the controls, and `F` stops working after any button is clicked.

This redesign keeps the existing full-screen player and its playback engine. It reorganizes the desktop chrome around what a viewer does most — play, seek, choose subtitles, change source — and moves the rest into one labeled Settings menu. It also fixes the interaction bugs behind the confusion.

The chosen approach is **B: rebuild the desktop chrome** rather than polish the existing bar or rebuild the watch experience as a new route.

## 2. Why

The user reported six concrete problems:

1. Icon-only controls with no labels or tooltips; nothing separates primary from advanced actions.
2. The subtitle picker puts offset, sync and appearance *after* the track list, so with 20 fetched tracks the controls are below the fold.
3. The header shows a hardcoded "Native player" pill instead of the server actually playing.
4. Escape while the shortcut sheet is open closes the whole player.
5. Clicking the video to reveal the UI pauses playback instead.
6. `F` (fullscreen) works only when focus is not on a control.

Investigation found six more issues in the same surface:

7. Fullscreen exists twice (header and transport bar) and drives two mechanisms (DOM fullscreen and the Electron window) that can disagree.
8. "Reload player" is permanently visible in the header, even during healthy playback.
9. Every menu opens in the same bottom-right corner, detached from the button that opened it.
10. Stats and screenshot are buried inside the Quality menu; the bottom bar also has an "eye-off hide controls" button and a literal `?` button.
11. The loading screen is a tiny "Loading player…" pill with no source, title or way out; the failure card does not name the server.
12. The source `<select>` in the side panel gives no feedback while a new server resolves, and the header/panel do not agree on which source is active.

## 3. Goals

1. Every control is understandable at a glance: visible labels for Subtitles and Settings, tooltips and accessible names for every icon button, and a clear primary play button.
2. Primary, secondary and advanced actions have separate homes. The transport bar keeps play/seek/volume/subtitles/settings/fullscreen; everything else moves into Settings.
3. The subtitle panel is usable with any number of tracks: the track list scrolls in its own area and offset/sync controls stay pinned and visible on both Tracks and Style.
4. The dialog header names the actual source (e.g. "Wattson"), its state (connecting/playing/failed), and shows useful title metadata.
5. Click, double-click, right-click, Escape and keyboard shortcuts behave consistently and layer correctly.
6. Fullscreen is one action with one mechanism per platform, reachable by button, double-click and `F`.
7. Loading, switching and failure states say what is happening, which source is involved, and what the user can do.
8. The episode/source panel gets source switching with active and resolving states, and keeps the existing season, search, spoiler and progress behavior.
9. All new copy exists in English and Arabic; the layout stays correct in RTL.
10. The mobile player deck receives the applicable improvements: the source name in its header, the shared source panel states, and pinned offset/appearance access in the caption sheet. Its existing gestures and structure stay.
11. `pnpm check` passes and the redesigned surface has colocated tests.

## 4. Non-goals

- Restructuring the mobile deck's transport or gesture model. Only the header source name and the caption sheet's offset/appearance access change.
- New playback features: skip intro, chapters, thumbnail scrub preview, watch party, next-episode countdown settings.
- Changing stream resolution, provider selection, lane ranking or measurement logic.
- Changing the settings schema, database, Electron main process, preload bridge or CSP.
- A new watch route or a persistent page-level player.
- Reworking subtitle search, parsing, sync algorithms or style ranges.
- Re-theming the app or adding brand colours.
- Popup/overlay redesign outside the player.

## 5. Anti-goals

- Removing an existing capability. PiP, stats, screenshot, sleep, speed, quality, audio and display mode must remain reachable.
- Tooltips as the only accessible name; every icon button keeps a real `aria-label`.
- Showing raw provider hosts, stream URLs or technical error strings.
- A menu that cannot be reached or dismissed by keyboard.
- A first click that performs a destructive or surprising action while the chrome is hidden.
- Changing mobile behaviour as a side effect of sharing subtitle components.
- Raw colours, arbitrary font sizes, new z-index numbers or off-scale radii.
- Adding a second way to fullscreen that can disagree with the first.

## 6. Constraints

- Desktop chrome applies when `useSmallPlayer()` is false (`> 767px` wide and `> 520px` high). The `smallScreen` branch in `native-player.tsx` keeps the current `PlayerMobileDeck`.
- Renderer code uses the `Platform` interface; no Electron imports. Fullscreen goes through `platform.setFullscreen` where it exists.
- TypeScript strictness applies (`exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`).
- User copy goes in `src/lib/i18n/strings.en.ts` and `strings.ar.ts`; `stringsAr` is typed as `Strings`.
- Styling uses existing media tokens and generated utilities. New UI does not introduce raw hex/rgb values, arbitrary type sizes, new z-index values or off-scale radii.
- The outer player is a Radix `Dialog`; the desktop Settings menu uses the installed `@radix-ui/react-dropdown-menu`, the subtitle panel uses `@radix-ui/react-popover` (new dependency), and tabs use the existing `Tabs` primitive. Popovers render inside the player root, not in a portal, so the player's local z-index rungs still apply.
- All desktop popovers rely on Radix's layer stack for outside-click and Escape; the custom help overlay is closed through the dialog's `onEscapeKeyDown` bridge.
- The mobile deck has its own caption sheet and does not use `SubtitleTrackMenu` / `SubtitleStyleMenu`; those modules are desktop-only in practice and may be refactored. `SeekBar` / `PlaybackClock` are shared with the mobile deck, so the seek-bar visual change is a desktop variant with the current default preserved. The new loading/failure stage is responsive and may replace the mobile pill/card, since it is strictly more informative.
- `pnpm check` is the gate. There is no lint autofix script.

## 7. Approaches considered

### A. Polish the existing bar

Add tooltips, reorder icons, fix the six reported bugs, add the server name and make the subtitle controls sticky.

- Smallest diff and lowest risk.
- Leaves 10–12 icons in one row, keeps two fullscreen controls and does not fix menu anchoring or the loading/error stages.

### B. Rebuild the desktop chrome (chosen)

Keep the full-screen dialog and playback engine, but recompose the header and transport bar: primary transport on the left, Subtitles and Settings as labeled buttons, fullscreen once. Move advanced tools into a Settings menu, rebuild the subtitle picker with tabs and a pinned offset bar, add source state to the header/panel, and fix the interaction model.

- Solves the comprehension problem structurally, not cosmetically.
- Confines the change to player feature components and strings; mobile deck untouched.
- Medium risk: a large component refactor and new popover dependency, but no engine, platform or persistence changes.

### C. Full watch-page rebuild

A dedicated watch route with a persistent top bar, a side panel that pushes the video instead of overlaying it, and a larger transport.

- Highest ceiling and room for future features.
- Changes routing, layout and page ownership; much larger than this complaint requires and risks the mobile/shared shell.

**Why B:** it fixes the reported issues and the underlying structure while preserving the working engine, the dialog model and the mobile player. C is a later project if the player needs to become a page.

## 8. Design

### 8.1 Desktop layout

```
┌ ←  Severance · S1 · E4 · "Woe's Hollow"          ● Wattson   [Episodes] ┐
│                                                                         │
│                                 video                                   │
│                                                                         │
│  ─────────────────●─────────────────────────────  12:04 / 48:10        │
│  ⏮   ▶   ⏭   🔊 ──────  12:04 / 48:10     CC Subtitles  ⚙ Settings  ⛶  │
└─────────────────────────────────────────────────────────────────────────┘
```

- The header floats on the top scrim and fades with the rest of the chrome.
- The transport floats on the bottom scrim.
- When the episode/source panel is open, the chrome stays visible; the panel sits above the transport bar on the right.
- When a popover is open, the chrome stays visible and the auto-hide timer is disarmed.
- The episode/source panel is **non-modal**: it does not disable playback shortcuts. Popovers, the help sheet and the still-watching prompt **are modal layers**: they suppress media shortcuts while open. Chrome visibility and keyboard suppression are separate rules.

### 8.2 Header

Left:

- Circular back/close button (`ArrowLeft`, RTL-aware) with tooltip "Back to title" and accessible label from existing `strings.actions.close`.
- Title block:
  - Series: line 1 is the series title; line 2 is `S1 · E4 · {episode label}`.
  - Movie: line 1 is the movie title; line 2 is `{year} · {runtime}` when both exist.
  - Never show the word "Playback" as metadata when richer data is available.

Right:

- **Source chip**: a pill button showing the resolved server and a status dot.
  - Playing with a lane: the slot label for `state.lane.provider`, e.g. **Wattson**. Tooltip: "Source: Wattson · Miami". For privacy, the lane name is optional; if it is shown it must be a display name, never a host.
  - Pinned but still resolving: `Wattson · Connecting…` with a pulsing dot.
  - Auto and still resolving: "Choosing source…" with a pulsing dot.
  - Failed with a pinned slot: the pinned label with a danger dot and "Source unavailable". Failed under Auto: generic "All sources failed" copy; do not invent an attempted name.
  - Clicking the chip opens the episode/source panel (for movies, the playback/source panel).
  - The chip reports **what is playing**, not the stored preference. The panel owns the preference and shows the actual source separately when they differ.
- **Episodes** button with icon and visible text when the title is a series; for a movie it reads **Playback** or is omitted if the panel adds nothing. It keeps `aria-expanded` and `aria-controls`.
- No fullscreen button in the header. No permanent reload button. No "Native player" pill.

The header is a dialogs primitive title/description: the title is the visible line 1, and the description is the metadata line so screen readers get both.

### 8.3 Transport bar

One seek row and one control row.

Seek row:

- Full-width seek bar above the controls.
- Hover shows a time preview; keyboard focus shows the visible focus ring on the rail.
- The rail is taller than today's 4 px (visual rail 4 px, hit area 24 px) with a 12 px thumb on hover/drag.
- Buffered ranges stay visible; A–B loop markers stay.

Control row, left to right:

1. **Previous episode** (only when available), standard icon button, tooltip includes the episode label.
2. **Play/Pause**: the primary action, 44 px, filled `media-ink` circle with a dark glyph. Tooltip/aria-label says "Play"/"Pause".
3. **Next episode** (only when available).
4. **Mute/volume** icon button plus a compact volume slider (desktop always visible). Volume above 100% shows a `Boost 150%` chip next to the slider; it is informative and clicking it resets to 100%? (Builder may keep it non-interactive; if interactive, use a button.)
5. **Time**: `12:04 / 48:10`, tabular, muted.
6. Flexible spacer.
7. **Subtitles**: labeled button (`Captions` + "Subtitles"). When a track is active, the label appends the language code, e.g. `Subtitles · EN`; when off, it stays "Subtitles". Active state uses the accent ink. Opens the subtitle panel.
8. **Settings**: labeled button (`Settings2` or `SlidersHorizontal` + "Settings"). Opens the Settings menu.
9. **Fullscreen**: icon button with tooltip; uses the single platform-aware fullscreen action.

Removed from the bar: audio, quality, display mode, speed, sleep, PiP, stats, screenshot, shortcuts, hide-controls and the header duplicate. They move into Settings.

Active-state chips appear in a quiet slot before the spacer when relevant:

- Sleep remaining (`Timer · 23:40`) is a button that opens Settings → Sleep.
- A–B loop (`Loop · A–B`) is a button that clears the loop, with tooltip "Clear A–B loop". The loop itself stays keyboard-only; Settings gains no Loop row.
- Volume boost (`Boost 150%`) is informational, with a tooltip explaining it. It is not interactive.
- A chip never exists without a matching state; no decorative badges.

### 8.4 Settings menu

A Radix dropdown anchored above the Settings button, aligned to its end edge. Media styling (`bg-media-raised`, `border-media-border`, `text-media-ink`). The root list shows the current value on every row, so state is visible before opening:

| Row | Value shown | Opens |
| --- | --- | --- |
| Quality | `Auto`, `1080p` | Submenu: Auto + levels; Auto hint "Adapts to your connection" |
| Speed | `1×` | Submenu: 0.5, 0.75, 1, 1.25, 1.5, 2 |
| Audio | Current track label/language | Submenu, only when more than one track |
| Display mode | `Fit` | Submenu: Fit / Stretch / Cover with one-line hints |
| Sleep timer | `Off`, `23:40 left`, `End of episode` | Submenu: Off, 15/30/45/60/90, End of episode |
| Picture in picture | — | Action, only when the browser supports it |
| Playback stats | `On` / `Off` | Toggles the existing stats panel |
| Save screenshot | — | Action; unavailable on the native engine, with an explanatory disabled state |
| Keyboard shortcuts | — | Closes the menu and opens the help overlay |

- No "Reload stream" in the menu. Recovery lives in the failure stage where it belongs.
- Submenus are keyboard navigable by Radix; each radio row shows a check.
- Choosing a value closes the submenu/root and returns focus to Settings.

### 8.5 Subtitle panel

A Radix popover anchored above the Subtitles button, width 420 px (`--layout-player-panel`), max height `min(70vh, 560px)`, flex column. It replaces the current single menu for desktop only.

Structure:

```
┌ Subtitles · English                              × ┐
│ [ Tracks ]  [ Style ]                              │
│ ┌ scrollable list ───────────────────────────────┐ │
│ │ Off                                            │ │
│ │ IN THIS VIDEO                                  │ │
│ │ English · Forced                          ✓    │ │
│ │ ONLINE                                         │ │
│ │ Arabic · OpenSubtitles · 4.2k · HI            │ │
│ │ English · OpenSubtitles · release name        │ │
│ │ …20 rows scroll here…                         │ │
│ └────────────────────────────────────────────────┘ │
│ Offset  −0.2 s          +0.1 −0.1  Reset  Sync now │
│ ─────────●────────────────────────────────────────  │
│ Active track · Saved                               │
└────────────────────────────────────────────────────┘
```

- **Tabs**: "Tracks" and "Style" using the existing `Tabs` primitive. Switching tabs does not reset the list.
- **Tracks tab**: Off, In this video, Online, status/error rows. Tracks are the only scrollable region (`flex-1 overflow-y-auto`). Row content follows today's `TrackRow`: language, release, provider/downloads/HI/format, check for active, spinner for loading. The panel is wider, so metadata gets one line and the release line truncates with a tooltip.
- **Style tab**: font size, family, colour, vertical position, live preview, reset. Uses the same controls as today, re-spaced and with `range-vela` rails.
- **Pinned offset footer (always visible on both tabs)**:
  - Label "Offset" and formatted value, e.g. `−0.2 s`.
  - A slider (`range-vela`) plus `−0.1 s`, `Reset`, `+0.1 s` buttons.
  - "Sync now" available for online tracks and "Saved" confirmation when the active track has a saved offset.
  - "Try next subtitle" as a quiet text action, only when a track is active.
  - The footer never scrolls and is never pushed below the list.
- Header shows the active language or "Off" and a close button.
- Escape and outside click close the panel, never the player (Radix layer stack).
- Search filters are out of scope; the track list scroll is the list's own.

### 8.6 Episode / source panel

Keep the existing panel structure and responsive behavior, with these changes:

- Header: series title eyebrow + "Episodes" title, or "Playback" for a movie.
- **Source section** replaces the native `<select>` with a labeled dropdown (`Wattson`, `Wraith`, …) that shows:
  - The **preference**: the selected option with a dot, including `Auto`.
  - The **actual source** on its own status line: `Playing from Wattson` (or `Auto (Wattson)` in the closed value), shown only once a lane exists. This line is what the header chip also uses, so the two cannot disagree.
  - While a switch resolves: the control is disabled and a status line reads `Switching to Wraith…`.
  - A short hint: "Tried first; other sources stay available."
  - No `session.ts` change. The panel receives `state.lane` and the resolving phase; when the session has no lane it shows the preference without inventing an attempt name.
- Season and search rows keep their behavior; spacing improves so the next-episode button does not crowd the search field.
- Spoilers toggle: pressed state means spoilers are shown; copy/icon reflects the action ("Hide spoilers" when shown, "Show spoilers" when hidden). This is a copy/icon change only.
- Episode cards keep current selection, watched and progress behavior.
- The panel's bottom edge sits above the new transport bar. Opening it keeps the header and transport visible.
- The movie version shows the source section, a one-line explanation that playback and resume position are owned by Vela, and the existing "Open in browser" action.

### 8.7 Loading, switching and failure stages

Replace the small loading pill with a full-stage state on the dark player surface:

- Ambient artwork (when provided) at low opacity/blur behind the content.
- Title and episode label.
- Status: "Connecting to Wattson…" / "Choosing the best source…" with a spinner.
- After 15 seconds: "This is taking longer than usual." plus "Choose another source" (opens the panel) and "Cancel" (closes the player).
- Failure stage: "This server could not play the title", the pinned server name when one is pinned (otherwise "No source could play this title"), and actions: **Try again**, **Choose another server**, **Back**. No raw error codes and no invented attempt name.
- Switching source or episode reuses the same stage with the new source name.
- A resolved stream clears the stage immediately; no stale overlay remains.
- The browser-preview iframe fallback keeps its existing timeout/error cards.

### 8.8 Interaction model

**Chrome visibility**

- Visible while paused, buffering, resolving, failed, or while any player layer (panel, popover, help, still-watching) is open.
- Visible on pointer move, keyboard focus, key press, or touch.
- Auto-hides after 3 s of inactivity only while playing and with no layer open.
- The cursor hides only when the chrome is hidden.
- The manual "hide controls" button is removed.

**Mouse**

- Click on the video surface:
  - If the chrome was hidden → reveal it and do not toggle playback.
  - If pointer movement just revealed it (within 1200 ms) → stay revealed and do not toggle.
  - Otherwise → toggle play/pause.
- Double-click on the video → fullscreen (same action as the button).
- Right-click on the video → suppress the browser context menu, reveal the chrome, do not toggle playback.
- The current full-screen paused "play" button is removed on desktop. A decorative, `pointer-events-none` center play glyph remains as an affordance while paused and chrome-visible; the video surface underneath receives the click, double-click and right-click. The transport's play button remains the accessible control.
- Clicking a control or a layer does not toggle playback.
- Clicking outside an open popover closes the popover and does not also toggle playback.
- Clicking the current episode in the panel still does nothing (no blank/restart).

**Keyboard**

- Shortcuts work while focus is on player buttons; the handler skips only editable/text controls (`input`, `textarea`, `select`, `[contenteditable]`).
- Space/Enter on a focused button are left to that button to avoid double activation; letter, arrow, comma/period and bracket shortcuts still fire.
- Media shortcuts are ignored while a modal player layer is open (except Escape). The non-modal episode/source panel does not disable them.
- Fix the help sheet: separate `J` (back 10 s) and `L` (forward 10 s); group rows under Playback, Subtitles and Episodes.
- `F` uses the one fullscreen action and works after any button click.
- Escape order: close the top modal layer (popover, help, still-watching) → close the episode/source panel → exit fullscreen → close the player.
- The episode/source panel starts open for series at ≥1024 px, as today. It keeps the chrome visible but does **not** suppress playback shortcuts, and it does not make the first Escape exit fullscreen or close the player before the panel.
- Android back uses the existing `useBackHandler` order: close layer → close panel → close player.

**Fullscreen**

- Electron/mobile shell: call `platform.setFullscreen(next)`; do not also request DOM fullscreen.
- Browser preview: use `document.requestFullscreen` / `document.exitFullscreen`.
- Track the real state from `fullscreenchange` only for the DOM path; for the shell path, keep local state and reset on close.
- One fullscreen button in the transport bar; double-click and `F` call the same function.
- The header no longer has a fullscreen button.

**Focus**

- Opening a popover moves focus inside and closing returns it to the trigger.
- Hiding the chrome blurs any focused chrome control (existing behavior, keep).
- `inert` remains on hidden chrome.

### 8.9 Component and file plan

| File | Change |
| --- | --- |
| `src/features/title/native-player.tsx` | Keep media/engine/state ownership; replace the desktop render branch with the new chrome components; fix click/keyboard/fullscreen/escape behavior; remove the old menu renderer and duplicate buttons |
| `src/features/title/player-dialog.tsx` | New header content (title, metadata, source chip, Episodes/Playback); remove duplicate fullscreen/reload/status pill; add resolving/failure stage; pass source/switching props to the panel; add fullscreen single-mechanism logic and escape bridge |
| `src/features/title/player-controls.tsx` *(new)* | Desktop transport bar composition and active-state chips |
| `src/features/title/player-settings-menu.tsx` *(new)* | Radix dropdown with submenus and actions |
| `src/features/title/player-subtitles-panel.tsx` *(new)* | Popover, tabs, scrollable list, pinned offset footer |
| `src/features/title/player-stage.tsx` *(new)* | Resolving/switching/failure stage |
| `src/features/title/player-panel.tsx` | Source dropdown with active/switching state; header, spacing and spoiler copy polish; movie source section |
| `src/features/title/player-timeline.tsx` | Desktop variant: taller hit area, hover thumb, time spacing; default appearance used by mobile stays as today; seeking behavior unchanged |
| `src/features/title/player-help.tsx` *(new, optional)* | Shortcut sheet, grouped and with corrected copy; may stay in `native-player.tsx` |
| `src/features/subtitles/subtitle-menu.tsx` | Refactor into `SubtitleTrackList`, `SubtitleOffsetBar`, `SubtitleStyleControls` used by the desktop panel; mobile does not import these |
| `src/lib/i18n/strings.en.ts`, `strings.ar.ts` | New player copy, corrected shortcut labels |
| `package.json` | Add `@radix-ui/react-popover` |

Presentation components take explicit props and do not read global state beyond settings already passed in. `NativePlayer` remains the owner of media/player state; `PlayerButton` remains the owner of dialog/session/panel state.

### 8.10 Mobile improvements

The mobile deck keeps its transport, sheets and gestures. It gains:

- **Source name in the dialog header.** The mobile pill gains a second line or compact trailing chip with the same source state as desktop (`Wattson`, `Connecting…`, `Choosing source…`). It truncates before the title does.
- **Caption sheet reachability.** A `Tracks` / `Style` segmented control at the top of the captions tab, replacing the appearance button that currently sits below the track list. The active caption view stays reachable without scrolling.
- **Pinned offset bar.** The offset slider, nudge buttons and saved state move into a fixed bar above the sheet's Done button, shown for both Tracks and Style. The track list is the only scrollable region.
- **Shared source panel.** The source dropdown improvements from §8.6 apply automatically because the panel is shared.
- **Existing gestures stay.** Double-tap center still toggles fullscreen; tap-to-reveal and tap-to-pause keep their current behavior. The desktop click fix must not intercept touch events.
- **Escape/back order.** Android back keeps its current layer → panel → player order.

### 8.11 Copy changes

New or changed English keys (Arabic equivalents in `strings.ar.ts`):

- `title.server` ("Source"), `title.serverAuto` ("Auto"), `title.sourceConnecting` ("Connecting to {server}…"), `title.sourceChoosing` ("Choosing source…"), `title.sourceUnavailable` ("Source unavailable"), `title.sourceHint` ("Tried first; other sources stay available."), `title.switchingTo` ("Switching to {server}…")
- `title.settings` ("Settings"), `title.subtitlesButton` ("Subtitles"), `title.shortcuts` ("Keyboard shortcuts"), `title.playbackStats` (reuse `stats`), `title.tryAgain` ("Try again"), `title.cancel` ("Cancel"), `title.slowSource` ("This is taking longer than usual.")
- `subtitles.tracks` ("Tracks"), `subtitles.style` ("Style"), `subtitles.activeTrack` ("Active track"), `subtitles.tryNext` exists, `subtitles.syncNow` exists, `subtitles.offsetPinnedHint` if needed.
- `title.displayFitHint`, `title.displayFillHint`, `title.displayZoomHint`
- `title.showSpoilers`, `title.hideSpoilers`
- Corrected `shortcutLabels`: `seekBack` ("Back 10 seconds"), `seekForward` ("Forward 10 seconds"), `seekFarBack`, `seekFarForward`; split the help rows so J and L each show the right label.
- Remove the visible use of `title.nativePlayer` in the header; the key may remain for other surfaces.

## 9. Accessibility

- Every icon-only button has an `aria-label`; tooltips are additive, not the name.
- The source chip's accessible name includes state: "Source: Wattson, playing" / "Source: choosing".
- Tabs use `role="tablist"`/`tab`/`tabpanel` through the existing primitive.
- Popovers are labeled dialogs/menus and return focus to their trigger.
- Menus support arrow keys, Home/End, typeahead where Radix provides it.
- The seek bar keeps its slider role and `aria-valuetext`; the volume slider keeps its label and percentage.
- Status changes (connecting, switching, failure) are announced through one polite live region; do not duplicate existing announcements.
- Focus is never left on an invisible control.
- Contrast follows the media tokens and the existing verified pairs; no new colours.
- RTL: use logical properties and `rtl:rotate-180` for directional icons; the transport order mirrors naturally.

## 10. Testing

Colocated Vitest tests, using `renderWithProviders` and `createTestPlatform`:

**Header / dialog**

- Header shows the active server label from `state.lane` while playing.
- Header shows "Connecting to …" while resolving and "Choosing source…" for auto.
- "Native player" is not rendered.
- Only one fullscreen control exists; the header has none.

**Interaction**

- Clicking the video while chrome is hidden reveals it and does not pause.
- A click immediately after pointer-move reveal does not pause; a later click toggles.
- Right-click reveals chrome, prevents the context menu, does not pause.
- `F` calls fullscreen after focus was left on a transport button.
- Space on a focused button does not double-toggle.
- Shortcuts are ignored while a popover is open but still work while the episode/source panel is open.
- Escape with the help sheet open closes the sheet and leaves the player mounted.
- Escape with a popover open closes the popover and leaves the player mounted.
- Escape with the episode/source panel open closes the panel before the player or fullscreen.
- The paused center play glyph does not intercept a click, double-click or right-click.
- Fullscreen on an Electron-like platform calls `platform.setFullscreen` and does not call `document.requestFullscreen`; on the web adapter it uses DOM fullscreen.

**Settings**

- The menu shows current Quality, Speed, Display and Sleep values.
- Choosing a quality/speed/display value updates settings and closes the menu.
- PiP/screenshot/help actions are present under the conditions described.
- Keyboard navigation reaches all submenus.

**Subtitles**

- With 20 online tracks, the offset slider and Sync are rendered and remain outside the scroll container.
- Switching to Style keeps the offset footer visible.
- Selecting a track still calls the controller; Off still clears.
- `PlayerMobileDeck` tests keep passing; the mobile deck does not import the refactored subtitle menu.

**Panel**

- Source dropdown shows the preference, plus `Playing from Wattson` when the active lane differs.
- Header chip and panel agree on the actual source.
- While switching, the dropdown is disabled and "Switching to …" is announced.
- Current episode click does not restart.
- The A–B loop chip clears the loop; the sleep chip opens Sleep.
- Misspelled `J / L` help copy is corrected.

**Manual acceptance (Electron)**

- 20 subtitles: offset/style reachable without scrolling.
- Esc on help/menu closes the layer, not the film.
- First click reveals, second click pauses; right-click reveals.
- F works after clicking play, subtitles, settings.
- Fullscreen button, double-click and F agree; exit restores chrome.
- Source chip names the playing server and opens the panel.
- Panel opening keeps chrome visible.

## 11. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Large `native-player.tsx` refactor regresses media logic | Move presentation only; keep engine/effects untouched; run existing player tests and add behavior tests |
| Shared subtitle menu breaks mobile | Keep the existing exported wrappers; add desktop composition on top; run `player-mobile-deck` tests |
| Radix popover/dropdown escape conflicts with outer dialog | Use Radix layer stack and a dialog `onEscapeKeyDown` bridge for the custom help layer; test both orders |
| Double fullscreen desync | One mechanism per platform; single action used by button/double-click/F |
| Auto-hide fights open layers | Disarm hide while a layer/panel is open; keep chrome visible |
| New copy missing Arabic | `stringsAr: Strings` forces both files; typecheck gate |
| Raw values sneak into new chrome | Use media tokens and existing primitives; run the design audit before finishing |

## 12. Success criteria

- All six reported issues are demonstrably fixed on desktop.
- The bottom bar has at most nine controls, with labels on Subtitles/Settings and tooltips on every icon.
- Advanced tools remain reachable, none removed.
- The subtitle panel's offset and Style controls are visible without scrolling at 20 tracks.
- The header names the source and its state.
- Mouse, keyboard, Escape and fullscreen behave predictably and match the UI.
- The mobile deck keeps its transport and gestures, shows the source name, exposes Tracks/Style without scrolling past the list, and pins the offset bar; its tests pass.
- `pnpm check` passes.

## 13. Decisions left to the builder

- Exact icon choices where the design names a role rather than a lucide icon.
- Whether the source chip's lane name ("Wattson · Miami") appears in the tooltip or is omitted.
- Whether the help sheet lives in `native-player.tsx` or its own component.
- Exact spacing/size within the token scale for the new transport bar.
- Whether a small entrance/exit transition is added to popovers, using existing motion tokens and reduced-motion rules.
- Test file split once the new components exist.

## 14. Calls made after the builder review

These were ambiguous in the first draft and are now settled:

1. **The episode/source panel is non-modal.** It starts open for series at ≥1024 px as today, keeps the chrome visible, but does not suppress playback shortcuts. Only popovers, help and still-watching suppress shortcuts. Escape closes a modal layer, then the panel, then fullscreen, then the player.
2. **The header reports the playing source; the panel reports the preference.** The header uses `state.lane` once playing. While resolving it names the pinned slot, or "Choosing source…" under Auto. Failure names the pinned slot or uses generic "No source could play this title". The panel shows the preference plus `Playing from Wattson` once a lane exists. No `session.ts` change.
3. **The paused center play overlay becomes decorative.** The full-screen button is removed on desktop; a `pointer-events-none` glyph remains, so video clicks/double-clicks/right-clicks behave normally. The transport button is the accessible control.
4. **Mobile keeps its transport and gains the applicable improvements.** `SeekBar` gets a desktop variant with the current default preserved; the new stage is responsive and may be used on mobile; the refactored subtitle menu remains desktop-only (the mobile deck uses its own sheet, which gets the pinned offset and top Tracks/Style control). The shared side panel gets the additive source-state improvements, not a redesigned layout.
5. **Active chips have defined actions.** Sleep opens Settings → Sleep; A–B loop clears the loop; Boost is informational. Settings gains no Loop row.
