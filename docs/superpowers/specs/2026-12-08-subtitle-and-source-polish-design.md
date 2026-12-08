# Native player subtitle and source polish — design

**Date:** 2026-12-08
**Status:** Approved by the user in chat ("the plan is good start building").

## Intent

Six small fixes in the native player, driven by how the player is actually used:

1. Subtitle offset nudges should be ±0.1 s and ±0.5 s, not one step size per
   platform.
2. Picking a subtitle must not reorder the online track list. The active file
   is identified by its selected mark/badge, not by moving to the top.
3. The offset footer must not repeat “Saved for this file”; the track row’s
   “Synced” badge is enough.
4. The header source pill must name the server the viewer picked manually.
   Today a pinned server can resolve through a fallback lane while the pill
   keeps naming the old lane, so it looks stuck.
5. Font size and vertical position become preset choices that scale with the
   player surface, replacing the raw pixel sliders in the player Style tab and
   in Settings.
6. Add a subtitle background choice: None (text shadow only), Soft dark box, or
   Solid dark box.

## Goals

- One predictable offset control on desktop and mobile.
- A stable, scannable subtitle list; the active file is always visibly marked.
- The header source pill updates as soon as the viewer picks a server.
- Subtitle appearance is readable on a phone in landscape and on a desktop
  without manual pixel tuning.
- Every appearance option is available in both the in-player Style tab and the
  Settings screen, with a live preview.

## Non-goals

- Changing subtitle search, parsing, provider ranking signals (title/year,
  downloads, language order), or sync/alignment algorithms.
- Adding a background colour picker or per-track appearance overrides.
- New provider declarations or server lanes.
- Changing the mobile deck transport or gesture model.

## Constraints

- Every new user-facing string goes in `strings.en.ts` and `strings.ar.ts`;
  placeholders and meaning must match.
- Colour literals stay in `src/styles/tokens.css`; the background presets reuse
  existing media scrim tokens.
- Settings are persisted per key through the zod schema; old
  `subtitleFontSizePx` / `subtitlePositionPx` values are ignored after this
  change.
- Tests are colocated and run under `pnpm check`.

## Approaches considered

### Subtitle size and position

- **A (chosen): stored presets, CSS `vh`/`clamp()` values.** Four sizes
  (`small`, `medium`, `large`, `xlarge`) and three positions (`bottom`,
  `lower`, `middle`). The overlay renders `clamp(min, <factor>vh, max)`, so the
  same setting is readable on a 400 px landscape phone and a desktop display.
  Previews use representative fixed pixel values.
- **B: fixed pixel presets.** Simple, but the same preset would be too large on
  a phone or too small on a large display, which is the problem being fixed.
- **C: percentage values computed in JavaScript from a measured player size.**
  Equivalent result but needs a resize observer/measurement plumbing and extra
  tests; CSS already gives us the same behaviour.

### Subtitle background

- **A (chosen): three presets** — None (current text shadow), Soft
  (`--media-scrim`), Solid (`--media-scrim-heavy`). Covers legibility without
  adding another colour control.
- **B: on/off toggle.** Does not distinguish night-scene readability from full
  caption-box styling.
- **C: background colour + opacity pickers.** More control than requested and
  more UI than the Style tab can hold comfortably.

### Stable track list

- **A (chosen): remove the preferred/synced sort boosts.** The list keeps its
  language → release/year → downloads order; selection only changes the
  check/highlight and the “Synced” badge. The persisted preference still drives
  automatic selection on the next open.
- **B: keep the boost and add a “Selected” badge.** The row would still jump,
  which is the reported problem.

### Source pill

- **A (chosen): a pinned server names the pill.** Once the viewer picks a
  server, `sourceDisplay` reports that server (`playing` or `connecting`); if
  playback actually fell back to another lane, the detail says “Playing from
  X”. Under Auto the pill continues to name the resolved lane.
- **B: keep naming the actual lane and only fix the panel’s switching line.**
  The viewer still sees the old name after choosing a new server, which is the
  report.

## Decisions

1. **Offset:** buttons are `−0.5 s`, `−0.1 s`, Reset, `+0.1 s`, `+0.5 s` in one
   five-column row. `SUBTITLE_OFFSET_STEP_MS` stays 100 ms;
   `SUBTITLE_OFFSET_LARGE_STEP_MS` becomes 500 ms and is also used by
   Shift+Z/X. The slider keeps 0.1 s steps.
2. **Stable list:** `rankOnlineTracks` no longer accepts/lifts
   `preferredTrackId` or `syncedTrackIds`. The hook stops passing them; the
   preference and synced id lists remain for auto-selection and badges.
3. **Saved note:** remove the `saved` line from `SubtitleOffsetBar` and the
   unused copy key. The “Synced” track badge remains.
4. **Source pill:** `sourceDisplay` prioritises the pinned slot label; Auto
   continues to show the lane. The side panel’s “Switching to …” line uses the
   chosen preference (Auto keeps the last active label).
5. **Appearance:** settings become `subtitleSize`, `subtitlePosition`, and
   `subtitleBackground`; the old px fields and constants are removed.
   - Sizes: small `clamp(15px, 2.1vh, 26px)`, medium `clamp(18px, 2.8vh, 34px)`,
     large `clamp(22px, 3.6vh, 44px)`, xlarge `clamp(27px, 4.5vh, 56px)`.
   - Positions: bottom `clamp(24px, 5.5vh, 72px)`, lower
     `clamp(52px, 12vh, 150px)`, middle `clamp(88px, 21vh, 260px)`. The
     overlay adds the mobile chrome `liftPx` on top with `calc()`.
   - Backgrounds: none (`text-shadow`), soft (`--media-scrim`), solid
     (`--media-scrim-heavy`), both boxes with a small radius and 0.5em side
     padding.
6. **UI parity:** the in-player Style tab uses segmented button groups; the
   Settings screen uses select rows for the same three presets. Both previews
   use the same background helper and representative preview sizes.
