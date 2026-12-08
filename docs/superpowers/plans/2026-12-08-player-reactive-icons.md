# Player Reactive Icons Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give every icon in the native player a press reaction and a semantic state motion, using the app's existing CSS motion tokens.

**Architecture:** A small `player-motion` module owns a press frame (CSS custom properties + one `:active` rule), a two-glyph crossfade, and a state-rotation wrapper. Every player surface swaps its raw lucide glyphs for these components; layout, labels and behaviour stay identical.

**Tech Stack:** React 19, TypeScript 5.9 (strict), Tailwind v4 CSS-first, Vitest + Testing Library, lucide-react. No new dependency; no motion/react in this feature.

**Spec:** `docs/superpowers/specs/2026-12-08-player-reactive-icons-design.md`

## Global Constraints

- **This workspace is not a git repository** (`Test-Path .git` is false). Do not run `git` steps; each task ends at its verification step.
- Node 22, pnpm 11. Gate: `pnpm check` (renderer typecheck, Electron typecheck, ESLint `--max-warnings=0`, Vitest once).
- TypeScript strictness: `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`, unused locals/params are errors. Optional props that may hold `undefined` are written `prop?: T | undefined`.
- Icons stay `aria-hidden`; every icon-only button keeps its existing `aria-label`. No copy, colour, size, layout, z-index or token changes.
- Motion is CSS only: `--dur-fast/base/slow`, `--ease-spring`, and the existing global reduced-motion rules (OS and `html[data-reduce-motion='true']`) must handle it. No JS animation, no pointer listeners, no re-render.
- Animate `transform`, `rotate`, `scale`, `opacity` only. Never width/height/top/left/filter/box-shadow.
- Tailwind v4 sets `rotate-*`/`scale-*` via the individual `rotate`/`scale` CSS properties, so transition those properties explicitly (`transition-[rotate,scale,opacity]`), not `transition-transform`.
- No provider-dependent components in `player-motion.tsx`; it renders plain spans and SVGs.

## Review Focus

- **A press inside a Radix menu row** (`div[role='menuitemradio']`, not a button) must still react. The selector must include `[role='menuitem']` and `[role='menuitemradio']`; jsdom cannot drive `:active`, so Task 4 verifies the selector by inspection and the manual pass covers it.
- **The press frame must not change control geometry or hit areas.** The frame is `inline-grid` with `line-height: 0` and `vertical-align: middle`; only transforms change. Task 2 asserts the play control remains exactly one named button.
- **Two-meaning icons must keep both glyphs mounted and hidden from assistive tech.** Task 1 asserts two SVGs and `aria-hidden`; Tasks 2–3 assert `data-state` flips.
- **Reduced motion must not leave a stuck transform.** Every press uses a `0.88` default that returns via the transition; with durations forced to `0ms` the final state is the resting icon. Task 7 verifies with the in-app switch.
- **The direction nudge is physical, not logical.** Skip-back moves left and skip-forward right in both LTR and RTL because the glyph keeps its physical direction; Task 7 checks Arabic UI and confirms no layout shift.

---

### Task 1: Motion primitive

**Files:**
- Create: `src/features/title/player-motion.tsx`
- Create: `src/features/title/player-motion.css`
- Test: `src/features/title/player-motion.test.tsx`

**Interfaces:**
- Consumes: `lucide-react` (`Maximize2`, `Minimize2`, `Pause`, `Play`, `Volume2`, `VolumeX` and the `LucideIcon` type), React types.
- Produces:
  - `type PlayerPress = 'scale' | 'back' | 'forward' | 'rotate' | 'gear' | 'none'`
  - `PlayerIconFrame({ press?: PlayerPress; pop?: boolean; className?: string; children: ReactNode })`
  - `PlayerIcon({ icon: LucideIcon; size: number; press?: PlayerPress; className?: string; fill?: string; strokeWidth?: number; pop?: boolean })`
  - `PlayerIconSwap({ first: LucideIcon; second: LucideIcon; active: boolean; size: number; mode?: 'fade' | 'tilt' | 'spin'; press?: PlayerPress; className?: string; fill?: string })`
  - `PlayerStateIcon({ icon: LucideIcon; size: number; on: boolean; onRotation?: number; press?: PlayerPress; className?: string })`
  - `PlayerPlayPause({ playing: boolean; size: number; className?: string; fill?: string })`
  - `PlayerVolumeIcon({ muted: boolean; size: number; className?: string })`
  - `PlayerFullscreenIcon({ fullscreen: boolean; size: number; className?: string })`
  - CSS classes `.vela-player-icon`, `.vela-icon-pop`; swap/state wrappers expose `data-state`.

- [ ] **Step 1: Write the failing test**

```tsx
// src/features/title/player-motion.test.tsx
import { Pause, Play, Settings2 } from 'lucide-react';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PlayerIcon, PlayerIconSwap, PlayerStateIcon } from './player-motion';

describe('player-motion', () => {
  it('renders the glyph hidden from assistive tech and carries the press intent', () => {
    const { container } = render(<PlayerIcon icon={Play} size={17} press="forward" />);
    const frame = container.querySelector('.vela-player-icon') as HTMLElement;

    expect(frame).toHaveAttribute('aria-hidden', 'true');
    expect(frame.style.getPropertyValue('--press-x')).toBe('2px');

    const svg = frame.querySelector('svg') as SVGSVGElement;
    expect(svg).toHaveAttribute('width', '17');
    expect(svg).toHaveAttribute('fill', 'none');
  });

  it('keeps both meanings mounted and reports which one is showing', () => {
    const { container, rerender } = render(
      <PlayerIconSwap first={Play} second={Pause} active={false} size={19} />,
    );
    const swap = container.querySelector('[data-state]') as HTMLElement;

    expect(swap).toHaveAttribute('data-state', 'first');
    expect(swap.querySelectorAll('svg')).toHaveLength(2);

    rerender(<PlayerIconSwap first={Play} second={Pause} active size={19} />);
    expect(container.querySelector('[data-state]')).toHaveAttribute('data-state', 'second');
  });

  it('turns a state icon around the press frame', () => {
    const { container, rerender } = render(
      <PlayerStateIcon icon={Settings2} size={16} on={false} />,
    );
    const state = container.querySelector('[data-state]') as HTMLElement;

    expect(state.style.transform).toBe('rotate(0deg)');
    expect(state.querySelector('.vela-player-icon')).not.toBeNull();

    rerender(<PlayerStateIcon icon={Settings2} size={16} on onRotation={90} />);
    expect(container.querySelector('[data-state]')).toHaveStyle({ transform: 'rotate(90deg)' });
  });
});
```

- [ ] **Step 2: Run the test and confirm it fails**

Run: `pnpm exec vitest run src/features/title/player-motion.test.tsx`
Expected: FAIL — cannot resolve `./player-motion`.

- [ ] **Step 3: Create `src/features/title/player-motion.css`**

```css
/* Player icon motion. Recipe: docs/superpowers/specs/2026-12-08-player-reactive-icons-design.md */
.vela-player-icon {
  display: inline-grid;
  place-items: center;
  line-height: 0;
  vertical-align: middle;
  transition: transform var(--dur-base) var(--ease-spring);
}

.vela-player-icon > svg {
  display: block;
}

:is(button, a, [role='menuitem'], [role='menuitemradio']):active .vela-player-icon {
  transform: translateX(var(--press-x, 0)) rotate(var(--press-rotate, 0deg))
    scale(var(--press-scale, 0.88));
}

.vela-icon-pop {
  animation: vela-icon-pop var(--dur-slow) var(--ease-spring) both;
}

@keyframes vela-icon-pop {
  from {
    opacity: 0;
    transform: scale(0.4);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}
```

- [ ] **Step 4: Create `src/features/title/player-motion.tsx`**

Implement exactly the interfaces above. Press intents map to CSS custom properties:

| `press` | `--press-scale` | `--press-x` | `--press-rotate` |
| --- | --- | --- | --- |
| `scale` (default) | `0.88` | — | — |
| `back` | `0.86` | `-2px` | — |
| `forward` | `0.86` | `2px` | — |
| `rotate` | `0.86` | — | `-45deg` |
| `gear` | `0.9` | — | `-30deg` |
| `none` | no style | — | — |

Type the custom-property style as `CSSProperties & { '--press-scale'?: string; '--press-x'?: string; '--press-rotate'?: string }`.

- `PlayerIconFrame` renders `<span aria-hidden="true" className={'vela-player-icon' + (pop ? ' vela-icon-pop' : '') + …} style={pressStyle}>`.
- `PlayerIcon` renders `<PlayerIconFrame …><Icon size={size} className={className ?? ''} fill={fill ?? 'none'} strokeWidth={strokeWidth ?? 2} /></PlayerIconFrame>`.
- `PlayerIconSwap` wraps `<PlayerIconFrame press={press}>` around `<span className="inline-grid place-items-center" data-state={active ? 'second' : 'first'}>` with both icons in `col-start-1 row-start-1`, each carrying `transition-[rotate,scale,opacity] duration-[var(--dur-base)] ease-spring`. Inactive classes: `fade` → `scale-50 opacity-0`; `tilt` → `scale-50 -rotate-45 opacity-0`; `spin` → `scale-50 -rotate-90 opacity-0`. Active: `rotate-0 scale-100 opacity-100`. `fill` passes to both.
- `PlayerStateIcon` renders `<span className="inline-grid place-items-center transition-transform duration-[var(--dur-slow)] ease-spring" style={{ transform: \`rotate(${on ? onRotation : 0}deg)\` }} data-state={on ? 'on' : 'off'}>` around a `PlayerIcon`.
- `PlayerPlayPause` = swap `Play`/`Pause`, `active={playing}`, `mode="tilt"`, default `fill="currentColor"`.
- `PlayerVolumeIcon` = swap `Volume2`/`VolumeX`, `active={muted}`, `mode="fade"`.
- `PlayerFullscreenIcon` = swap `Maximize2`/`Minimize2`, `active={fullscreen}`, `mode="tilt"`.

- [ ] **Step 5: Run the test and confirm it passes**

Run: `pnpm exec vitest run src/features/title/player-motion.test.tsx`
Expected: PASS, 3 tests.

- [ ] **Step 6: Typecheck the new module**

Run: `pnpm typecheck`
Expected: no errors.

---

### Task 2: Desktop transport

**Files:**
- Modify: `src/features/title/player-controls.tsx`
- Test: `src/features/title/player-controls.test.tsx` (create)

**Interfaces:**
- Consumes: `PlayerIcon`, `PlayerPlayPause`, `PlayerVolumeIcon`, `PlayerFullscreenIcon` from Task 1.
- Produces: no new exports.

- [ ] **Step 1: Write the failing test**

Create `src/features/title/player-controls.test.tsx`:

```tsx
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PlaybackClock } from '@/lib/playback/clock';
import { strings } from '@/lib/strings';
import { renderWithProviders } from '@/test/render';
import { PlayerControls } from './player-controls';

const clock: PlaybackClock = {
  read: () => ({ current: 0, duration: 600, buffered: [] }),
  subscribe: () => () => undefined,
  isPaused: () => true,
};

function controls(overrides: { playing?: boolean; muted?: boolean } = {}) {
  return (
    <PlayerControls
      clock={clock}
      active
      playing={overrides.playing ?? false}
      volume={0.8}
      muted={overrides.muted ?? false}
      boost={1}
      onPrevious={vi.fn()}
      onNext={vi.fn()}
      onTogglePlay={vi.fn()}
      onToggleMute={vi.fn()}
      onChangeVolume={vi.fn()}
      onSeek={vi.fn()}
      subtitlesMenu={<span />}
      settingsMenu={<span />}
      fullscreen={false}
      onToggleFullscreen={vi.fn()}
      sleepRemaining={null}
      onOpenSleep={vi.fn()}
      loopA={null}
      loopB={null}
      loopActive={false}
      onClearLoop={vi.fn()}
    />
  );
}

describe('PlayerControls icons', () => {
  it('keeps play/pause as one button with a two-state swap', () => {
    const { rerender } = renderWithProviders(controls());
    const play = screen.getByRole('button', { name: strings.title.play });

    expect(play.querySelector('[data-state]')).toHaveAttribute('data-state', 'first');
    expect(play.querySelectorAll('svg')).toHaveLength(2);

    rerender(controls({ playing: true }));
    const pause = screen.getByRole('button', { name: strings.title.pause });

    expect(screen.getAllByRole('button', { name: strings.title.pause })).toHaveLength(1);
    expect(pause.querySelector('[data-state]')).toHaveAttribute('data-state', 'second');
  });

  it('swaps the mute glyph without changing the button', () => {
    const { rerender } = renderWithProviders(controls());
    const mute = screen.getByRole('button', { name: strings.title.mute });

    expect(mute.querySelector('[data-state]')).toHaveAttribute('data-state', 'first');

    rerender(controls({ muted: true }));
    const unmute = screen.getByRole('button', { name: strings.title.unmute });

    expect(unmute.querySelector('[data-state]')).toHaveAttribute('data-state', 'second');
  });
});
```

- [ ] **Step 2: Run the test and confirm it fails**

Run: `pnpm exec vitest run src/features/title/player-controls.test.tsx`
Expected: FAIL — `[data-state]` is null on the existing buttons.

- [ ] **Step 3: Swap the transport glyphs**

In `src/features/title/player-controls.tsx`:

- Import `PlayerIcon`, `PlayerPlayPause`, `PlayerVolumeIcon`, `PlayerFullscreenIcon` from `./player-motion`; remove `Maximize2`, `Minimize2`, `Pause`, `Play`, `Volume2`, `VolumeX` from the `lucide-react` import.
- Previous: `<PlayerIcon icon={SkipBack} size={17} press="back" />`.
- Primary: `<PlayerPlayPause playing={playing} size={19} className="translate-x-px" />`.
- Next: `<PlayerIcon icon={SkipForward} size={17} press="forward" />`.
- Mute: `<PlayerVolumeIcon muted={muted || volume === 0} size={18} />`.
- Sleep chip: `<PlayerIcon icon={Timer} size={12} />`.
- Loop chip: `<PlayerIcon icon={Repeat2} size={12} />`.
- Fullscreen: `<PlayerFullscreenIcon fullscreen={fullscreen} size={18} />`.

Do not change button classes or labels.

- [ ] **Step 4: Run the tests and confirm they pass**

Run: `pnpm exec vitest run src/features/title/player-controls.test.tsx src/features/title/native-player.test.tsx`
Expected: PASS (new tests plus the existing desktop chrome tests).

---

### Task 3: Mobile deck

**Files:**
- Modify: `src/features/title/player-mobile-deck.tsx`
- Test: `src/features/title/player-mobile-deck.test.tsx`

**Interfaces:**
- Consumes: `PlayerIcon`, `PlayerIconFrame`, `PlayerPlayPause`, `PlayerStateIcon` from Task 1.
- Produces: `SpeedGlyph` and `XGlyph` keep their names and render inside a press frame.

- [ ] **Step 1: Write the failing test**

First allow the test helper to pass `playing` through: in `Deck`, change `playing={false}` to `playing={props.overrides?.playing ?? false}`. Then add inside `describe('PlayerMobileDeck')`:

```tsx
it('keeps the play control as one two-state swap', () => {
  const { rerender } = renderWithProviders(<Deck overrides={{ playing: false }} />);

  expect(
    screen.getByRole('button', { name: strings.title.play }).querySelector('[data-state]'),
  ).toHaveAttribute('data-state', 'first');

  rerender(<Deck overrides={{ playing: true }} />);

  expect(
    screen.getByRole('button', { name: strings.title.pause }).querySelector('[data-state]'),
  ).toHaveAttribute('data-state', 'second');
});
```

- [ ] **Step 2: Run the test and confirm it fails**

Run: `pnpm exec vitest run src/features/title/player-mobile-deck.test.tsx -t "two-state swap"`
Expected: FAIL — `[data-state]` is null.

- [ ] **Step 3: Swap the deck glyphs**

In `src/features/title/player-mobile-deck.tsx`:

- Import `PlayerIcon`, `PlayerIconFrame`, `PlayerPlayPause`, `PlayerStateIcon` from `./player-motion`; drop `Pause` and `Play` from the `lucide-react` import (keep the rest).
- `SpeedGlyph` and `XGlyph`: wrap the existing `<svg>` in `<PlayerIconFrame>…</PlayerIconFrame>`; no other change.
- Remove `active:scale-95` from `CHIP` (leave `transition-colors`).
- Primary play button: remove `transition-transform active:scale-95`; render `<PlayerPlayPause playing={playing} size={21} className="ms-0.5" />`.
- Rotate: `<PlayerStateIcon icon={Rotate3d} size={16} on={landscape} onRotation={180} press="rotate" />`.
- Hide: `<PlayerIcon icon={EyeOff} size={16} />`.
- Previous / next: `PlayerIcon` with `SkipBack`/`SkipForward`, `press="back"`/`"forward"`.
- Replay ±10 s: `RotateCcw` `press="back"`, `RotateCw` `press="forward"`.
- Tabs and chips: wrap `Captions` (15/13), `Gauge` (15/13), `AudioLines` (15/13), `Timer` (15/13), `Scaling` (13) with `PlayerIcon` at the existing sizes.
- Ticks: `Check` at 12 and 13 with `pop` and their existing `strokeWidth`; keep the 16 px quality tick with `pop`.
- Spinners: `<PlayerIcon icon={LoaderCircle} size={…} press="none" className="animate-spin" />`; keep trailing spinners non-animated on press.

Do not change sheet layout, labels or handlers.

- [ ] **Step 4: Run the mobile tests and confirm they pass**

Run: `pnpm exec vitest run src/features/title/player-mobile-deck.test.tsx src/features/title/native-player.mobile.test.tsx`
Expected: PASS, including the 7 existing deck tests.

---

### Task 4: Settings menu and subtitle panel

**Files:**
- Modify: `src/features/title/player-settings-menu.tsx`
- Modify: `src/features/title/player-subtitles-panel.tsx`
- Test: `src/features/title/player-settings-menu.test.tsx`

**Interfaces:**
- Consumes: `PlayerIcon`, `PlayerStateIcon` from Task 1.
- Produces: no new exports. The settings trigger wrapper exposes `data-state="off" | "on"`.

- [ ] **Step 1: Write the failing test**

Extend the `menu()` helper to accept `open?: boolean` (`open={overrides.open ?? true}`), then add:

```tsx
it('turns the settings glyph with the menu state', () => {
  const { rerender } = renderWithProviders(menu({ open: false }));
  const trigger = screen.getByRole('button', { name: strings.nav.settings });

  expect(trigger.querySelector('[data-state]')).toHaveAttribute('data-state', 'off');

  rerender(menu({ open: true }));
  expect(trigger.querySelector('[data-state]')).toHaveAttribute('data-state', 'on');
});
```

- [ ] **Step 2: Run the test and confirm it fails**

Run: `pnpm exec vitest run src/features/title/player-settings-menu.test.tsx`
Expected: FAIL — `[data-state]` is null inside the trigger.

- [ ] **Step 3: Wrap the menu glyphs**

In `player-settings-menu.tsx`:

- Trigger: `<PlayerStateIcon icon={Settings2} size={17} on={open} onRotation={90} press="gear" />`.
- `SubTrigger` icons (`Gauge`, `AudioLines`, `Scaling`, `Timer` at 15): pass wrapped values, e.g. `icon={<PlayerIcon icon={Gauge} size={15} />}`.
- `ChevronRight`: `<PlayerIcon icon={ChevronRight} size={13} press="none" className="rtl:rotate-180" />`.
- `Choice` tick: `<PlayerIcon icon={Check} size={13} press="none" pop className="shrink-0 text-media-ink" />`.
- PiP (`PictureInPicture2` 15), stats (`Activity` 15) and the stats tick (`Check` 13, `pop`): wrap, keeping existing classes.

In `player-subtitles-panel.tsx`:

- Header `Captions` → `PlayerIcon` at 17.
- Close `X` → `PlayerIcon` at 16.

- [ ] **Step 4: Run the menu and subtitle-panel tests**

Run: `pnpm exec vitest run src/features/title/player-settings-menu.test.tsx src/features/title/player-subtitles-panel.test.tsx`
Expected: PASS.

---

### Task 5: Drawer and shared subtitle controls

**Files:**
- Modify: `src/features/title/player-panel.tsx`
- Modify: `src/features/subtitles/subtitle-menu.tsx`

**Interfaces:**
- Consumes: `PlayerIcon` from Task 1.
- Produces: no new exports.

- [ ] **Step 1: Wrap the drawer glyphs**

In `player-panel.tsx`:

- Episode card play glyph: `<PlayerIcon icon={Play} size={14} className="translate-x-px" fill="currentColor" />`.
- Watched tick (`Check` 14) and spoiler `EyeOff`/`Eye` (12 and 11): `PlayerIcon`; give the tick `pop`.
- Source dropdown `ChevronDown` (13): `PlayerIcon` with `press="none"` and its existing class.
- Search (13): `PlayerIcon` with `press="none"` (decorative inside a label).
- Next episode (`SkipForward` 15): `press="forward"`.
- Open-in-browser (`ExternalLink` 12): `press="none"` (decorative after the text).
- Header close (`X`): `press="scale"`.

- [ ] **Step 2: Wrap the shared subtitle controls**

In `subtitles/subtitle-menu.tsx`:

- Selected ticks (`Check` 13): `PlayerIcon` with `press="none"` and `pop`.
- Row and loading spinners (`LoaderCircle` 13/12): `PlayerIcon` with `press="none"` and `className="animate-spin"`.
- `Captions` (12) and `SkipForward` (12): `PlayerIcon`; use `press="forward"` on the "try next subtitle" action.

- [ ] **Step 3: Run the affected suites**

Run: `pnpm exec vitest run src/features/title/player-panel.test.tsx src/features/title/player-subtitles-panel.test.tsx src/features/title/player-mobile-deck.test.tsx src/features/subtitles`
Expected: PASS.

---

### Task 6: Overlays, dialog header and stage

**Files:**
- Modify: `src/features/title/native-player.tsx`
- Modify: `src/features/title/player-dialog.tsx`
- Modify: `src/features/title/player-stage.tsx`
- Test: `src/features/title/player-stage.test.tsx`

**Interfaces:**
- Consumes: `PlayerIcon`, `PlayerPlayPause` from Task 1.
- Produces: no new exports.

- [ ] **Step 1: Write the failing test**

Add to `player-stage.test.tsx`:

```tsx
it('puts the retry glyph inside the reactive icon frame', () => {
  renderWithProviders(
    <PlayerStage mode="failed" title="Fight Club" sourceLabel="Wattson" onRetry={vi.fn()} />,
  );

  const retry = screen.getByRole('button', { name: strings.title.tryAgain });
  expect(retry.querySelector('.vela-player-icon')).not.toBeNull();
});
```

- [ ] **Step 2: Run the test and confirm it fails**

Run: `pnpm exec vitest run src/features/title/player-stage.test.tsx -t "reactive icon frame"`
Expected: FAIL — no `.vela-player-icon` in the button.

- [ ] **Step 3: Wrap the overlay and header glyphs**

`player-stage.tsx`: `TriangleAlert` (22) and spinner (`LoaderCircle` 22, `press="none"`, `animate-spin`) → `PlayerIcon`; `RotateCcw` (14) → `press="back"`; `ListVideo` (14) → `PlayerIcon`; `ArrowLeft` (14) → `press="back"` keeping `rtl:rotate-180`.

`native-player.tsx`: offset/sync `Captions` (15) → `PlayerIcon` with `press="none"`; buffering spinner (14) → `press="none"`, `animate-spin`; paused centre glyph → `<PlayerPlayPause playing={false} size={28} className="ml-1" />`; retry `RotateCcw` (13) → `press="back"`; play-next `Play` (14) → `PlayerIcon` with `fill="currentColor"`; help-sheet close `X` (16) → `PlayerIcon`.

`player-dialog.tsx`: `ArrowLeft` (18) → `press="back"`, keep `rtl:rotate-180`; `ListVideo` (17/16) → `PlayerIcon`; slow-stage retry `RotateCcw` (14) → `press="back"`. Leave the title-page `PlayerButton` play glyph untouched (out of scope).

- [ ] **Step 4: Run the player suites**

Run: `pnpm exec vitest run src/features/title/player-stage.test.tsx src/features/title/native-player.test.tsx src/features/title/native-player.mobile.test.tsx src/features/title/player-dialog.test.tsx src/features/title/player-dialog.native-fallback.test.tsx`
Expected: PASS.

---

### Task 7: Documentation, full gate and manual acceptance

**Files:**
- Modify: `DESIGN_TOKENS.md`

**Interfaces:**
- Consumes: everything above.
- Produces: none.

- [ ] **Step 1: Document the motion recipe**

In the "Elevation and motion" section of `DESIGN_TOKENS.md`, add one paragraph:

> Player icons follow the same contract: a press scales the glyph to `0.88` (directional glyphs nudge 2 px, rotate/settings glyphs turn 30–45°) over `--dur-base` with `--ease-spring`; two-meaning glyphs crossfade with a small rotate/scale; selected ticks pop in once at `--dur-slow`. The shared components live in `src/features/title/player-motion.tsx`. Reduced motion collapses all of it through the duration tokens above.

- [ ] **Step 2: Run the full gate**

Run: `pnpm check`
Expected: both typechecks clean, ESLint 0 warnings, all Vitest files pass.

- [ ] **Step 3: Manual acceptance in the browser preview**

Run: `pnpm dev:web`, open a title and start playback.

- Every transport, deck, chip, sheet, menu and drawer icon visibly reacts on press.
- Play/pause, mute/unmute and fullscreen/exit crossfade once; no flicker or double icon.
- The settings glyph turns when its menu opens; the rotate glyph settles at 180° in landscape; ticks pop in.
- Nothing moves while idle; chrome still auto-hides after 3 s while playing.
- Turn on the in-app Reduce motion setting: every state change is instant, nothing is left mid-transform.
- Switch the interface language to Arabic: no layout shift when pressing directional icons, and the back arrows still mirror.

- [ ] **Step 4: Report**

Summarize the files touched, the `pnpm check` result and any visual deviation from the spec. Do not claim completion without the gate output.
