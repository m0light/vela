# Player Reactive Icons — Design

**Date:** 2026-12-08
**Status:** Draft for approval
**Scope:** Every icon rendered by the native player dialog on desktop and mobile: transport bar, mobile deck, settings menu, subtitle panel, episode/source drawer, resolving/failure stage, status overlays and the dialog header. The title-page launch button and the rest of the app keep their current icons.

## 1. Intent

The player's icons are static stamps. Pressing a control changes a background tint or nothing at all, play/pause is an instant glyph swap, and the settings gear looks identical open and closed. The player should feel like the controls heard the tap: a short physical reaction on press, and a small semantic motion when an icon's meaning changes.

Chosen behaviour, agreed with the user: **A + B** — press reaction everywhere, semantic state motion where an icon means something. No ambient/idle animation.

## 2. Why

- Touch users get no tactile confirmation from icon buttons; only some chips scale.
- Play ⇄ pause, mute ⇄ unmute and fullscreen ⇄ exit swap by unmounting one SVG and mounting another; the eye reads a flicker, not a state change.
- The gear button gives no hint that its menu is open; the rotate button does not reflect the orientation it just applied.
- Selected ticks in menus appear with no transition, so "what did I just choose" is easy to miss on a phone.
- The chrome auto-hides after 3 s, so any feedback must be legible in under ~200 ms.

## 3. Goals

1. Every interactive icon in the player reacts within one frame of a press with a transform-only motion; no layout shift.
2. State-changing icons animate the transition between their two meanings (play/pause, mute/unmute, fullscreen/exit, gear open/closed, orientation, selected tick).
3. Icons remain `aria-hidden` decoration inside labelled buttons; accessible names, focus rings and `inert` behaviour are unchanged.
4. Reduced motion already collapses every animation to instant through the existing CSS duration tokens and the global `prefers-reduced-motion` / `data-reduce-motion` rules; the design adds no JS motion path that bypasses them.
5. No re-render of the player, no per-tick work, no pointer listeners; the clock tick path is untouched.
6. `pnpm check` passes and the new primitive has colocated tests.

## 4. Non-goals

- Ambient or looping icon animation while the chrome is visible.
- Animating the seek bar, scrims, sheets, toasts or volume slider (they already have their own motion).
- The title-page `PlayerButton` and icons outside the player.
- Changing icon choices, sizes, layout, copy, colours, tokens or z-index.
- Adding a dependency.

## 5. Anti-goals

- Motion that fights playback: nothing loops, nothing moves without user input or a state change.
- Scaling the whole control in addition to the icon (double motion).
- Animated icons inside `inert`/hidden chrome, or an animation that delays the auto-hide.
- Replacing accessible names with animation or `aria-live` chatter.
- Animating `width`, `height`, `top`, `left`, filters or box-shadows.

## 6. Approach

### A. Press only
Scale the icon on `:active`. Quiet but leaves the abrupt glyph swaps.

### B. Press + semantic state motion (chosen)
A plus stacked crossfades for two-meaning icons, state rotation for the gear/orientation icons, and a pop-in for ticks. Every motion is driven by CSS transitions or one short keyframe.

### C. Idle "breathing" accent
Rejected earlier: perpetual motion beside video competes for attention and costs battery on phones.

**Library decision:** motion/react is installed and used elsewhere, but this task does not use it. The app already owns a motion contract — `--dur-fast/base/slow`, `--ease-spring`, and global reduced-motion rules that zero those durations — and press/state feedback here is a CSS transform problem. CSS keeps the player off the JS frame path, needs no `useReducedMotion` branch per icon, and automatically honours the in-app reduce-motion switch. motion/react stays available for future effects that need springs, layout or exit orchestration.

## 7. Design

### 7.1 Shared primitive

`src/features/title/player-motion.tsx` (new) exports:

- `PlayerIcon` — wraps one lucide (or custom) glyph in a `<span class="vela-player-icon">` and sets press intent through CSS custom properties.
  Props: `icon`, `size`, `press` (`scale` | `back` | `forward` | `rotate` | `gear` | `none`, default `scale`), `className`, `fill`, `strokeWidth`, `pop`.
- `PlayerIconSwap` — a stacked pair of icons that crossfades between meanings.
  Props: `first`, `second`, `active` (show second), `size`, `mode` (`fade` | `spin` | `tilt`), `data`-friendly `state`.
- Thin wrappers built on it: `PlayerPlayPause`, `PlayerVolumeIcon`, `PlayerFullscreenIcon`.
- `PlayerStateIcon` — one icon whose resting rotation follows a boolean (settings gear 0°/90°, rotate button 0°/180°). The press motion nests inside it so both can coexist.

`src/features/title/player-motion.css` (new, imported by the module, same pattern as `flip-card.css`) holds:

```css
.vela-player-icon {
  display: inline-grid;
  place-items: center;
  transition: transform var(--dur-base) var(--ease-spring);
}
:is(button, [role='menuitem'], [role='menuitemradio'], a):active .vela-player-icon {
  transform: translateX(var(--press-x, 0)) rotate(var(--press-rotate, 0deg))
    scale(var(--press-scale, 0.88));
}
.vela-icon-pop { animation: vela-icon-pop var(--dur-slow) var(--ease-spring) both; }
@keyframes vela-icon-pop { from { opacity: 0; transform: scale(0.4); } to { opacity: 1; transform: scale(1); } }
```

The selector is scoped by the unique `.vela-player-icon` class, so it works in Radix portals without adding a `group` class to dozens of buttons and cannot leak to non-player icons. Transforms only; `transform`/`opacity` never trigger layout.

### 7.2 Press intents

| Intent | CSS vars | Used by |
| --- | --- | --- |
| `scale` (default) | `scale .88` | play/pause, volume, fullscreen, captions, gauge, audio, timer, scaling, activity, PiP, search, close/X, list, check rows |
| `back` | `scale .86`, `x −2px` | previous episode, skip back 10 s, back arrow |
| `forward` | `scale .86`, `x +2px` | next episode, skip forward 10 s, "try next subtitle" |
| `rotate` | `scale .86`, `rotate −45°` | rotate-screen button (in addition to its state rotation) |
| `gear` | `scale .9`, `rotate −30°` | settings trigger; the resting 0°/90° state lives on the outer wrapper |
| `none` | — | purely decorative glyphs (offset/sync flash, paused centre glyph, buffering spinner) |

The nudge is physical, matching the glyph's direction, not the reading direction. The icon stays put in RTL because the glyph still points left/right.

### 7.3 Semantic state motion

| Control | Motion |
| --- | --- |
| Play / pause (desktop, mobile, play-next, paused glyph) | Crossfade + `scale .55` + `rotate ∓35°`, `--dur-base`, spring |
| Mute / unmute | Crossfade + `scale .55`, `--dur-base` |
| Fullscreen / exit fullscreen | Crossfade + `rotate 45°` + `scale .55` |
| Settings trigger | Resting rotation 0° → 90° while its dropdown is open, `--dur-slow`, spring |
| Rotate screen | Resting rotation 0° → 180° when landscape, plus the press spin |
| Selected tick (`Check`) in menus, sheets and quality grid | `vela-icon-pop` on mount (scale .4 → 1, `--dur-slow`) |
| Loader spinners | Unchanged (`animate-spin`); already reactive and cheap |
| Volume boost / sleep / loop chips | Icon gets the default press; the chip keeps its border/colour state |
| Mobile chips | Remove `active:scale-95` so only the icon reacts; the chip keeps its colour state |
| Mobile primary play button | Remove `active:scale-95`; the icon's press is the feedback |
| Desktop primary button | Keep the button's hover scale; the icon carries the press |

Both icons of a swap stay mounted so no exit orchestration is needed; only `opacity` and `transform` change. The wrapper carries `data-state` for tests and future styling.

### 7.4 Coverage

| File | Icons |
| --- | --- |
| `player-controls.tsx` | skip back/forward, play/pause, volume, timer, loop, fullscreen |
| `player-mobile-deck.tsx` | rotate, hide, skip back/forward, replay ±10 s, play/pause, captions, gauge, scaling, audio, speed glyph, sleep, sheet ticks, close |
| `player-settings-menu.tsx` | settings trigger, submenu row icons, chevron, ticks, PiP, activity, stats |
| `player-subtitles-panel.tsx` | captions, close |
| `subtitle-menu.tsx` | ticks, spinners, captions, "try next" |
| `native-player.tsx` | offset/sync captions, buffering spinner, paused glyph, retry, play-next |
| `player-dialog.tsx` | back arrow, list-video, retry |
| `player-stage.tsx` | back, list-video, retry, alert, spinner |
| `player-panel.tsx` | play, tick, eye, search, skip-forward, chevron, external link, close |

Behavioural and semantic motion is added only where noted; everything else gets the press intent.

## 8. Files touched

| File | Change |
| --- | --- |
| `src/features/title/player-motion.tsx` *(new)* | Primitive, swap, state icon, wrappers |
| `src/features/title/player-motion.css` *(new)* | Press rule, pop keyframe |
| `src/features/title/player-motion.test.tsx` *(new)* | Primitive tests |
| `src/features/title/player-controls.tsx` | Swap play/volume/fullscreen, wrap transport icons, remove duplicate button scale |
| `src/features/title/player-mobile-deck.tsx` | Wrap deck/sheet icons, custom glyphs get `className`, drop chip `active:scale-95` |
| `src/features/title/player-settings-menu.tsx` | Gear state rotation, wrap row icons, tick pop |
| `src/features/title/player-subtitles-panel.tsx` | Wrap header icons |
| `src/features/subtitles/subtitle-menu.tsx` | Wrap ticks/spinners/actions |
| `src/features/title/native-player.tsx` | Wrap overlay icons |
| `src/features/title/player-dialog.tsx` | Wrap header/stage-fallback icons |
| `src/features/title/player-stage.tsx` | Wrap stage icons |
| `src/features/title/player-panel.tsx` | Wrap drawer icons |
| `DESIGN_TOKENS.md` | One line documenting the icon motion recipe (no new tokens) |

## 9. Testing and acceptance

Colocated Vitest (`renderWithStrings`/testing-library):

- `PlayerIcon` renders its glyph `aria-hidden`, forwards `size`, and sets the press intent attribute/vars.
- `PlayerIconSwap` renders both glyphs, exposes `data-state="first|second"`, and flips with the prop.
- `PlayerStateIcon` reflects its boolean in the resting transform.
- Existing `player-controls`, `player-mobile-deck`, `native-player`, `player-settings-menu`, `player-dialog` tests keep passing unchanged.
- `pnpm check` (typecheck, Electron typecheck, lint, full suite).

Manual acceptance in `pnpm dev:web` at desktop and phone widths:

- Every control reacts on press; nothing moves without input.
- Play/pause, mute, fullscreen and the gear transition smoothly and only once.
- With OS or in-app reduce motion on, all state changes are instant and nothing is missing.
- Chrome auto-hide timing is unchanged; the sheet and menus still open/close instantly enough to feel responsive.

## 10. Risks

| Risk | Mitigation |
| --- | --- |
| Motion makes the player feel busy | Press is ≤180 ms and only under the finger; no loops; semantic motion only on meaning changes |
| Stacked swap icons change layout | Both icons share one `grid` cell; wrapper size is the icon size |
| `:active` selector misses a control type | Test in-browser; add `[role='menuitem']` and `a` to the selector as needed |
| Double motion from existing `active:scale-*` | Remove those two chip/primary scales where the icon now reacts |
| Reduced motion bypass | CSS-only motion; verify with the in-app switch and OS setting |
| Diff touches many files | Mechanical wrapper swaps only; no layout, copy or logic changes; full suite is the gate |

## 11. Success criteria

- Every interactive icon in the player gives press feedback.
- The five two-meaning icons morph instead of flickering.
- Ticks pop in; gear and rotate buttons reflect their state.
- Reduce motion makes all of it instant with no visual residue.
- No new dependency, no player re-render, `pnpm check` green.
