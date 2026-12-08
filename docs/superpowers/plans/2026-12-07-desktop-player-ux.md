# Desktop Native Player UX Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the native player's desktop chrome around clear, labeled controls and predictable interactions, and carry the applicable improvements to the mobile header and caption sheet.

**Architecture:** Keep `NativePlayer` as the owner of media state and `PlayerButton` as the owner of dialog/session state. Extract the presentation into focused player components: a transport bar, a Settings dropdown, a subtitle popover with a pinned offset footer, a resolving/failure stage, and a platform-aware fullscreen hook. Shared subtitle primitives feed both the desktop popover and the mobile caption sheet. A single source-display helper keeps the header and source panel honest.

**Tech Stack:** React 19, TypeScript, Vite, Radix Dialog/DropdownMenu/Tabs/Popover/Tooltip, Tailwind v4 tokens, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-07-desktop-player-ux-design.md`

## Global Constraints

- Desktop chrome applies when `useSmallPlayer()` is false. Mobile gains only the header source name, the shared source panel states, and pinned offset/appearance access in the caption sheet.
- Use the `Platform` interface only; no Electron imports. Fullscreen uses `platform.setFullscreen` where present, DOM fullscreen only in the web adapter.
- TypeScript strict mode is on: `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`; unused locals/params are errors.
- All copy goes in `src/lib/i18n/strings.en.ts` and `strings.ar.ts`; `stringsAr` is typed as `Strings`.
- Use media tokens (`media-*`) and generated utilities. No raw hex/rgb, arbitrary type sizes, new z-index values or off-scale radii.
- New dependency allowed: `@radix-ui/react-popover`. Use the already-installed DropdownMenu, Tabs and Tooltip.
- Do not change `session.ts`, provider selection, repository, database, Electron main/preload or CSP.
- This is not a git repository. Use test/typecheck checkpoints instead of commits.
- Final gate: `pnpm check` (renderer + Electron typecheck, ESLint with zero warnings, Vitest once).

## Review Focus

1. **Escape while a layer is open** must close only that layer, never the film. Tested in Task 7.
2. **First click after idle** must reveal the chrome, not pause; the next click pauses. Right-click must reveal and suppress the context menu. Tested in Task 6.
3. **Keyboard after clicking a control** must keep working: `F`, arrows and letters still fire; Space on a focused button must not double-activate. Tested in Task 7.
4. **Fullscreen mechanism** must be singular per platform and must not desync when the request fails. Tested in Task 2.
5. **Subtitle offset and Style with 20 tracks** must stay reachable without scrolling on desktop and mobile. Tested in Tasks 5 and 10.
6. **Source naming** must be consistent: the header says what is playing, the panel says the preference and the actual source. Tested in Tasks 1, 3 and 9.

---

### Task 1: Source display helper and new copy

**Files:**
- Create: `src/features/title/player-source.ts`
- Test: `src/features/title/player-source.test.ts`
- Modify: `src/lib/i18n/strings.en.ts`, `src/lib/i18n/strings.ar.ts`

**Interfaces:**
- Produces:
  ```ts
  export type SourceState = 'playing' | 'connecting' | 'failed';
  export interface SourceDisplay { label: string; detail: string | null; state: SourceState; }
  export function sourceDisplay(input: {
    phase: PlaybackPhase;
    laneProvider: string | null;
    preferredServer: string;
  }): SourceDisplay;
  ```

- [ ] **Step 1: Write the failing test**

Test cases in `player-source.test.ts`:

```ts
it('names the playing lane even when another source is pinned', () => {
  expect(sourceDisplay({ phase: 'playing', laneProvider: 'vidy', preferredServer: 'vidnest' }))
    .toMatchObject({ label: 'Wattson', state: 'playing' });
});

it('names the pinned slot while connecting', () => {
  expect(sourceDisplay({ phase: 'resolving', laneProvider: null, preferredServer: 'vidnest' }))
    .toMatchObject({ label: 'Wraith', state: 'connecting' });
});

it('says it is choosing under auto', () => {
  expect(sourceDisplay({ phase: 'resolving', laneProvider: null, preferredServer: 'auto' }))
    .toMatchObject({ label: strings.title.sourceChoosing, state: 'connecting' });
});

it('uses generic failure copy under auto', () => {
  expect(sourceDisplay({ phase: 'fallback', laneProvider: null, preferredServer: 'auto' }))
    .toMatchObject({ label: strings.title.noSourceWorked, state: 'failed' });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm exec vitest run src/features/title/player-source.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the helper and add copy**

Add the English and Arabic keys:

| Key | English | Arabic |
| --- | --- | --- |
| `title.source` | Source | المصدر |
| `title.sourceAuto` | Auto | تلقائي |
| `title.sourceConnecting` | Connecting to {server}… | جارٍ الاتصال بـ {server}… |
| `title.sourceChoosing` | Choosing source… | جارٍ اختيار المصدر… |
| `title.sourceUnavailable` | Source unavailable | المصدر غير متاح |
| `title.sourceHint` | Tried first; other sources stay available. | يُجرّب أولًا؛ تبقى المصادر الأخرى متاحة. |
| `title.switchingTo` | Switching to {server}… | جارٍ التبديل إلى {server}… |
| `title.playingFrom` | Playing from {server} | يُشغّل من {server} |
| `title.noSourceWorked` | No source could play this title | تعذّر التشغيل من أي مصدر |
| `title.slowSource` | This is taking longer than usual. | يستغرق هذا وقتًا أطول من المعتاد. |
| `title.tryAgain` | Try again | إعادة المحاولة |
| `title.cancel` | Cancel | إلغاء |
| `title.shortcuts` | Keyboard shortcuts | اختصارات لوحة المفاتيح |
| `title.backToTitle` | Back to title | العودة إلى الصفحة |
| `title.displayFitHint` | See the whole frame | إظهار الإطار كاملًا |
| `title.displayFillHint` | Fill the screen; may stretch | ملء الشاشة؛ قد تمدّ الصورة |
| `title.displayZoomHint` | Fill the screen and crop the edges | ملء الشاشة مع قصّ الحواف |
| `title.showSpoilers` | Show spoilers | إظهار الحرق |
| `title.hideSpoilers` | Hide spoilers | إخفاء الحرق |
| `title.loopClear` | Clear A–B loop | مسح تكرار A–B |
| `title.volumeBoostTooltip` | Volume boost is on. Shift + ↑ / ↓ adjusts it. | تعزيز الصوت مفعّل. استخدم Shift + ↑ / ↓ للضبط. |
| `title.screenshotUnavailable` | Screenshots are unavailable in the native player | لقطات الشاشة غير متاحة في المشغّل الأصلي |
| `title.shortcutGroups.playback` | Playback | التشغيل |
| `title.shortcutGroups.subtitles` | Subtitles | الترجمة |
| `title.shortcutGroups.episodes` | Episodes | الحلقات |

Implement `sourceDisplay` in the order: lane wins; fallback pinned/generic; pinned connecting; auto choosing. Use `serverSlot`, `serverLabel`, `AUTO_SERVER`, and `strings.title.sourceConnecting.replace('{server}', label)`.

- [ ] **Step 4: Run the test and typecheck**

Run: `pnpm exec vitest run src/features/title/player-source.test.ts`
Expected: PASS.
Run: `pnpm typecheck`
Expected: exit 0 (both dictionaries satisfy `Strings`).

---

### Task 2: Platform-aware fullscreen hook

**Files:**
- Create: `src/features/title/use-player-fullscreen.ts`
- Test: `src/features/title/use-player-fullscreen.test.tsx`
- Modify: `src/features/title/player-dialog.tsx`

**Interfaces:**
- Consumes: `Platform` from `@/lib/platform/types`.
- Produces:
  ```ts
  export interface PlayerFullscreen {
    fullscreen: boolean;
    enter: () => void;
    exit: () => void;
    toggle: () => void;
  }
  export function usePlayerFullscreen(options: {
    platform: Platform;
    elementRef: React.RefObject<HTMLElement | null>;
  }): PlayerFullscreen;
  ```

- [ ] **Step 1: Write the failing test**

Use `renderHook`:

```ts
it('uses the shell for Electron-like platforms and never requests DOM fullscreen', () => {
  const setFullscreen = vi.fn().mockResolvedValue(undefined);
  const platform = { ...createTestPlatform(), kind: 'electron' as const, setFullscreen };
  const request = vi.spyOn(HTMLElement.prototype, 'requestFullscreen');
  const { result } = renderHook(() => usePlayerFullscreen({ platform, elementRef: { current: null } }));
  act(() => result.current.toggle());
  expect(setFullscreen).toHaveBeenCalledWith(true);
  expect(request).not.toHaveBeenCalled();
  expect(result.current.fullscreen).toBe(true);
});

it('uses DOM fullscreen in the browser preview', () => {
  const platform = { ...createTestPlatform(), kind: 'web' as const, setFullscreen: undefined };
  const request = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', { configurable: true, value: request });
  const element = document.createElement('div');
  const { result } = renderHook(() => usePlayerFullscreen({ platform, elementRef: { current: element } }));
  act(() => result.current.toggle());
  expect(request).toHaveBeenCalled();
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm exec vitest run src/features/title/use-player-fullscreen.test.tsx`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the hook and integrate it**

- `usesShell = platform.setFullscreen !== undefined`.
- `enter` sets state true, then either calls the shell or `elementRef.current?.requestFullscreen()`; on rejection set state false.
- `exit` sets state false, then either calls the shell with false or `document.exitFullscreen()` when `document.fullscreenElement`.
- Listen to `fullscreenchange` only when `!usesShell`.
- In `player-dialog.tsx`, replace the local `fullscreen` state, the `fullscreenchange` effect and the inline `toggleFullscreen`/`exitFullscreen` with the hook. Keep the mobile lifetime effect: call `enter()` when the player opens on the native platform and `exit()` on cleanup.
- `handleOpenChange(false)` calls `exit()`.
- Pass `fullscreen` and `toggle` to `NativePlayer` and the dialog's Escape handler.

- [ ] **Step 4: Run the tests**

Run: `pnpm exec vitest run src/features/title/use-player-fullscreen.test.tsx src/features/title/player-dialog.test.tsx`
Expected: PASS.

---

### Task 3: Header with source name and useful metadata

**Files:**
- Modify: `src/features/title/player-dialog.tsx`
- Test: `src/features/title/player-dialog.test.tsx`

**Interfaces:**
- Consumes: `sourceDisplay` from Task 1, `usePlayerFullscreen` from Task 2.
- Produces: header markup with a source chip button (`aria-label` includes the source) and a panel button; no `Native player` pill, no header fullscreen, no permanent retry.

- [ ] **Step 1: Write the failing tests**

In `player-dialog.test.tsx`:

```ts
it('names the playing server in the header', async () => {
  // open NativeTestPlayer, wait for the native player, then:
  expect(await screen.findByText('Wattson')).toBeInTheDocument();
});

it('does not show the hardcoded native player pill', async () => {
  // after opening:
  expect(screen.queryByText(strings.title.nativePlayer)).not.toBeInTheDocument();
});

it('keeps the header free of a fullscreen control', async () => {
  // after opening:
  const header = screen.getByRole('button', { name: strings.actions.close }).closest('header');
  expect(within(header!).queryByRole('button', { name: strings.actions.fullscreen })).toBeNull();
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pnpm exec vitest run src/features/title/player-dialog.test.tsx`
Expected: FAIL on the new assertions.

- [ ] **Step 3: Rebuild the header**

- Compute `source = sourceDisplay({ phase: nativePhase, laneProvider: playbackState.lane?.provider ?? null, preferredServer: settings.preferredServer })`.
- Desktop header:
  - Back button with `title.backToTitle` tooltip.
  - Title line = `displaySeries`; description = `S1 · E4 · label` for series, `year · runtime` for a movie using `formatRuntime`.
  - Right side: source chip button (dot colored by `source.state`, label; `aria-label={`${strings.title.source}: ${source.detail ?? source.label}`}`; click opens the panel) and the Episodes/Playback button.
  - Remove the status pill, retry button and fullscreen button.
- Mobile header: keep the compact pill, but add a second line under the title with the source label (truncated). Keep the back and panel buttons.
- Use `Tooltip` for the back and panel icons where they are icon-only.

- [ ] **Step 4: Run the tests**

Run: `pnpm exec vitest run src/features/title/player-dialog.test.tsx`
Expected: PASS.

---

### Task 4: Player types, desktop transport bar and Settings menu

**Files:**
- Modify: `src/features/title/player-types.ts`
- Create: `src/features/title/player-chrome.ts`
- Create: `src/features/title/player-controls.tsx`
- Create: `src/features/title/player-settings-menu.tsx`
- Test: `src/features/title/player-settings-menu.test.tsx`
- Modify: `src/features/title/native-player.tsx`
- Test: `src/features/title/native-player.test.tsx`

**Interfaces:**
- Move to `player-types.ts`:
  ```ts
  export type PlayerQuality = number | 'auto';
  export interface QualityLevel { index: number; height: number | null; label: string; frameRate: number | null; bitrate: number | null; }
  export interface AudioOption { index: number; label: string; lang: string; }
  ```
- `PlayerControlsProps`:
  ```ts
  export interface PlayerControlsProps {
    clock: PlaybackClock;
    active: boolean;
    playing: boolean;
    volume: number;
    muted: boolean;
    boost: number;
    previousLabel?: string | undefined;
    nextLabel?: string | undefined;
    onPrevious?: (() => void) | undefined;
    onNext?: (() => void) | undefined;
    onTogglePlay: () => void;
    onToggleMute: () => void;
    onChangeVolume: (value: number) => void;
    onSeek: (target: number) => void;
    subtitlesMenu: React.ReactNode;
    settingsMenu: React.ReactNode;
    fullscreen: boolean;
    onToggleFullscreen: () => void;
    sleepRemaining: number | null;
    onOpenSleep: () => void;
    loopActive: boolean;
    onClearLoop: () => void;
  }
  ```
- `PlayerSettingsMenuProps`:
  ```ts
  export interface PlayerSettingsMenuProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    initialSubmenu?: 'quality' | 'audio' | 'speed' | 'display' | 'sleep' | null;
    quality: PlayerQuality;
    levels: readonly QualityLevel[];
    onChooseQuality: (value: PlayerQuality) => void;
    rate: number;
    onChooseRate: (value: number) => void;
    audioTracks: readonly AudioOption[];
    audioTrack: number;
    onChooseAudio: (index: number) => void;
    displayMode: PlayerDisplayMode;
    onChooseDisplayMode: (mode: PlayerDisplayMode) => void;
    sleepDeadline: number | null;
    sleepAtEnd: boolean;
    onSleepChange: (deadline: number | null, atEnd: boolean) => void;
    canPip: boolean;
    pipActive: boolean;
    onTogglePip: () => void;
    statsOpen: boolean;
    onToggleStats: () => void;
    canScreenshot: boolean;
    onScreenshot: () => void;
    onOpenHelp: () => void;
  }
  ```
- `player-chrome.ts` exports `playerIconButton`, `playerPrimaryButton`, `playerTextButton`, `playerPopoverPanel`, `playerMenuRow` class strings.

- [ ] **Step 1: Write the failing Settings test**

`player-settings-menu.test.tsx`:

```ts
it('shows current values and chooses a speed', () => {
  const onChooseRate = vi.fn();
  renderWithProviders(<PlayerSettingsMenu open onOpenChange={() => {}} rate={1} onChooseRate={onChooseRate} ... />);
  expect(screen.getByRole('menuitem', { name: /Speed/ })).toHaveTextContent('1×');
  fireEvent.click(screen.getByRole('menuitem', { name: /Speed/ }));
  fireEvent.click(screen.getByRole('menuitemradio', { name: '1.5×' }));
  expect(onChooseRate).toHaveBeenCalledWith(1.5);
});

it('exposes display, sleep and advanced actions in the root', () => { ... });
it('does not show the old Hide controls or shortcut question-mark buttons', () => { ... });
```

In `native-player.test.tsx`, add:

```ts
it('renders labeled Subtitles and Settings controls', () => {
  renderPlayer();
  expect(screen.getByRole('button', { name: /Subtitles/ })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Settings/ })).toBeInTheDocument();
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pnpm exec vitest run src/features/title/player-settings-menu.test.tsx src/features/title/native-player.test.tsx`
Expected: FAIL — modules and labels missing.

- [ ] **Step 3: Implement the types, toolbar and Settings menu**

- Move the local `Quality`, `QualityLevel`, `AudioOption` definitions out of `native-player.tsx`; import `PlayerQuality`, `QualityLevel`, `AudioOption` from `player-types.ts` (rename uses).
- `player-chrome.ts`: centralize the media button/popover class strings; no raw values.
- `player-controls.tsx`: composition from the design sketch. Seek row, then transport row. `PlaybackClock` readout. Primary play button uses `playerPrimaryButton`. Subtitles/Settings slots render the passed nodes. Fullscreen icon button wrapped in `Tooltip`. Prev/next only when handlers exist. Volume slider desktop-only. Active chips: sleep (opens Settings with the sleep submenu), A–B loop (clears), boost (informational with tooltip).
- `player-settings-menu.tsx`: Radix DropdownMenu with `side="top" align="end"`, media styling, submenus for Quality, Speed, Audio, Display and Sleep; root actions for PiP, stats, screenshot, shortcuts. Use `initialSubmenu` on the matching `DropdownMenu.Sub` `defaultOpen`.
- Integrate in `native-player.tsx`: desktop branch renders `<PlayerControls … />`; remove the old desktop right cluster, the hide-controls button, the `?` button, the display-mode cycler, the sleep/PiP/audio/quality/speed buttons and the old Quality/audio/speed/sleep menu JSX. Keep the old subtitles menu state temporarily; the Subtitles slot is a button that sets `menu='subtitles'`.
- `settingsOpen` and `settingsSubmenu` state live in `NativePlayer`; opening the sleep chip sets `settingsSubmenu='sleep'` and `settingsOpen=true`.
- Remove Stats/Screenshot from the old Quality menu path.

- [ ] **Step 4: Run the tests**

Run: `pnpm exec vitest run src/features/title/player-settings-menu.test.tsx src/features/title/native-player.test.tsx src/features/title/native-player.mobile.test.tsx`
Expected: PASS (update mobile test selectors only if the desktop-only changes affected them; the mobile deck is untouched).

---

### Task 5: Subtitle panel with pinned offset

**Files:**
- Modify: `package.json` (add `@radix-ui/react-popover`)
- Create: `src/features/title/player-subtitles-panel.tsx`
- Test: `src/features/title/player-subtitles-panel.test.tsx`
- Modify: `src/features/subtitles/subtitle-menu.tsx`
- Modify: `src/features/title/native-player.tsx`

**Interfaces:**
- Produces:
  ```ts
  export interface PlayerSubtitlesPanelProps {
    controller: SubtitleController;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onSync: () => void;
  }
  ```
- New subtitle exports:
  ```ts
  export function SubtitleTrackList({ controller }: { controller: SubtitleController }): React.JSX.Element;
  export function SubtitleOffsetBar({ controller, onSync, variant, stepMs, showTryNext }: {
    controller: SubtitleController;
    onSync: () => void;
    variant?: 'desktop' | 'mobile' | undefined;
    stepMs?: number | undefined;
    showTryNext?: boolean | undefined;
  }): React.JSX.Element;
  export function SubtitleStyleControls({ variant }: { variant?: 'desktop' | 'mobile' | undefined }): React.JSX.Element;
  ```

- [ ] **Step 1: Add the dependency**

Run: `pnpm add @radix-ui/react-popover`
Expected: `package.json` and `pnpm-lock.yaml` update; install succeeds.

- [ ] **Step 2: Write the failing panel test**

Build a controller with 20 online tracks (same shape as `player-mobile-deck.test.tsx`). Render `PlayerSubtitlesPanel` with `open`.

```ts
it('keeps the offset controls outside the track scroll with 20 tracks', () => {
  expect(screen.getByRole('slider', { name: strings.subtitles.offset })).toBeInTheDocument();
  expect(screen.getByRole('slider', { name: strings.subtitles.offset }).closest('[data-subtitle-scroll]')).toBeNull();
  expect(screen.getByText('Arabic subtitle 20')).toBeInTheDocument();
});

it('keeps the offset footer on the Style tab', () => {
  fireEvent.click(screen.getByRole('tab', { name: strings.subtitles.style }));
  expect(screen.getByRole('slider', { name: strings.subtitles.fontSize })).toBeInTheDocument();
  expect(screen.getByRole('slider', { name: strings.subtitles.offset })).toBeInTheDocument();
});

it('selects and clears tracks', () => { ... });
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `pnpm exec vitest run src/features/title/player-subtitles-panel.test.tsx`
Expected: FAIL — module not found.

- [ ] **Step 4: Refactor the subtitle components and build the panel**

- Split `subtitle-menu.tsx` into `SubtitleTrackList`, `SubtitleOffsetBar`, `SubtitleStyleControls`; keep `RetryNote`, `TrackRow`, `SectionLabel`, `SubtitleRange` internal. Use media tokens.
- `SubtitleTrackList`: Off, In-video, Online, errors/status; wrap rows in the caller's scroll container.
- `SubtitleOffsetBar`: offset value, slider, nudge buttons (stepMs), reset, Sync now, saved/chip, optional Try next. Desktop compact; mobile 44 px targets.
- `SubtitleStyleControls`: font size, family, colour, position, preview, reset; no back button (caller owns navigation).
- `player-subtitles-panel.tsx`: Radix Popover anchored to a labeled trigger (`Subtitles` + language code). Content uses `Tabs` with media class overrides; Tracks tab renders `<div data-subtitle-scroll className="min-h-0 flex-1 overflow-y-auto">` around `SubtitleTrackList`; Style tab renders `SubtitleStyleControls`; the footer renders `SubtitleOffsetBar` outside the scroll container.
- Integrate in `native-player.tsx`: remove the old `menu` state and subtitle menu JSX, add `subtitlesOpen`, render the panel as the `subtitlesMenu` slot. Remove `SubtitleTrackMenu`/`SubtitleStyleMenu` imports/exports if now unused.

- [ ] **Step 5: Run the tests**

Run: `pnpm exec vitest run src/features/title/player-subtitles-panel.test.tsx src/features/title/native-player.test.tsx`
Expected: PASS.

---

### Task 6: Pointer behavior and the paused glyph

**Files:**
- Modify: `src/features/title/native-player.tsx`
- Test: `src/features/title/native-player.test.tsx`

**Interfaces:**
- Produces: `WAKE_CLICK_GRACE_MS = 1200`; a decorative desktop paused glyph with `data-testid="player-paused-glyph"` and `pointer-events-none`; `onContextMenu` on the player root.

- [ ] **Step 1: Write the failing tests**

```ts
it('reveals the chrome on the first click without pausing', () => {
  // hide controls (play, advance 3s), then fireEvent.click(video)
  expect(playSpy).not.toHaveBeenCalled();
  expect(screen.getByTestId('player-paused-glyph')).toBeInTheDocument();
});

it('pauses on the next click once the chrome is visible', () => { ... });

it('suppresses the context menu and reveals the chrome on right-click', () => {
  const event = createEvent.contextMenu(video);
  fireEvent(video, event);
  expect(event.defaultPrevented).toBe(true);
  expect(screen.getByLabelText(strings.title.settings)).toBeInTheDocument(); // chrome visible
});

it('replaces the full-screen paused button with a non-interactive glyph', () => {
  expect(screen.getByTestId('player-paused-glyph')).toHaveClass('pointer-events-none');
  expect(screen.queryByRole('button', { name: strings.title.play })).not.toBeInTheDocument();
});
```

Mock `HTMLMediaElement.prototype.play`/`pause` with resolved promises where needed; use fake timers for the 220 ms click delay.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pnpm exec vitest run src/features/title/native-player.test.tsx`
Expected: FAIL on the new assertions.

- [ ] **Step 3: Implement the pointer model**

- Add `wakeRevealAtRef`. The container pointer-move handler calls `revealControls()`; when the chrome was hidden and the pointer is a mouse, set `wakeRevealAtRef.current = Date.now()`.
- `handleVideoClick`: capture `wasHidden = !controlsVisible` before revealing; if `wasHidden` or `Date.now() - wakeRevealAtRef.current < WAKE_CLICK_GRACE_MS`, clear the wake timestamp and return; otherwise keep the 220 ms toggle timer.
- Add `onContextMenu` on the player root: `preventDefault()`, `revealControls()`, no toggle.
- Keep touch handling untouched; the click handler already returns early when `suppressClickRef` is set.
- Replace the full-screen `showPlayOverlay` button with a `pointer-events-none` decorative glyph, rendered only when `!smallScreen`. Keep `aria-hidden`.
- Add `data-testid` to the glyph.

- [ ] **Step 4: Run the tests**

Run: `pnpm exec vitest run src/features/title/native-player.test.tsx`
Expected: PASS.

---

### Task 7: Keyboard, Escape layering, help sheet and auto-hide

**Files:**
- Modify: `src/features/title/native-player.tsx`
- Modify: `src/features/title/player-dialog.tsx`
- Modify: `src/features/title/player-help.tsx` (create if the sheet is extracted)
- Test: `src/features/title/native-player.test.tsx`
- Test: `src/features/title/player-dialog.test.tsx`

**Interfaces:**
- Produces:
  ```ts
  export interface NativePlayerHandle { closeTopLayer: () => boolean; }
  ```
  `NativePlayerProps` gains `ref?: React.Ref<NativePlayerHandle>` and `chromePinned?: boolean`.
- `PlayerButton` passes `ref={nativePlayerRef}` and `chromePinned={panelOpen}`.

- [ ] **Step 1: Write the failing tests**

Native player:

```ts
it('toggles fullscreen with F after a transport button has focus', () => {
  const onToggleFullscreen = vi.fn();
  // render with the spy; focus the Settings button; fireEvent.keyDown(window, { key: 'f' });
  expect(onToggleFullscreen).toHaveBeenCalled();
});

it('does not double-toggle when Space is pressed on a focused button', () => {
  // focus play; fire keyDown(window, { key: ' ' }) with target = the button
  expect(playSpy).not.toHaveBeenCalled();
});

it('closes the help sheet through closeTopLayer', () => {
  // press '?', assert help; act(() => ref.current?.closeTopLayer()); expect help gone;
});

it('ignores media keys while a modal layer is open', () => {
  // open help with '?', fire 'f', expect onToggleFullscreen not called
});

it('lists J and L with the correct labels', () => {
  // open help; expect text 'Back 10 seconds' and 'Forward 10 seconds'
});
```

Dialog:

```ts
it('closes the episode panel on Escape before the player', async () => {
  // open series player, open Episodes, press Escape on document
  expect(screen.getByTestId('native-player')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: strings.actions.close })).???
});
```

Use the panel's accessible name (`Episodes`) to assert it closed.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pnpm exec vitest run src/features/title/native-player.test.tsx src/features/title/player-dialog.test.tsx`
Expected: FAIL on the new assertions.

- [ ] **Step 3: Implement the keyboard and layer model**

- Add `useImperativeHandle` to `NativePlayer`; `closeTopLayer` closes `settingsOpen`, then `subtitlesOpen`, then `helpOpen`, returning true when it closed one.
- Add `chromePinned` to `NativePlayer`; include it in `chromeShown` and in `armHide`'s guard. `PlayerButton` passes `panelOpen`.
- Dialog content `onEscapeKeyDown`: if `nativePlayerRef.current?.closeTopLayer()` returns true, `preventDefault()`. Else if `panelOpen`, `preventDefault()` and close the panel. Else if `fullscreen`, `preventDefault()` and call `exit()`.
- Remove the document-level Escape capture effect from `NativePlayer` and the global switch `case 'Escape'`.
- Keyboard guard: return only for `input`, `textarea`, `select`, `[contenteditable]`; return while a modal layer is open (`settingsOpen || subtitlesOpen || helpOpen || stillWatchingOpen || upNext !== 'idle'`); return for Space/Enter when the target is a button/link/`[role=button]`.
- `F` calls the same `fullscreenRef.current()`.
- Help: group rows under `strings.title.shortcutGroups.*`; split J and L into separate rows; fix `SHORTCUTS` labels so J uses `seekBack` and L uses `seekForward`.
- Auto-hide: include settings/subtitles/help/still-watching/up-next/chrome-pinned; open layers call `revealControls()`.
- `useBackHandler` key switches to `settingsOpen || subtitlesOpen || helpOpen`; closing sets all false.

- [ ] **Step 4: Run the tests**

Run: `pnpm exec vitest run src/features/title/native-player.test.tsx src/features/title/player-dialog.test.tsx`
Expected: PASS.

---

### Task 8: Resolving and failure stages

**Files:**
- Create: `src/features/title/player-stage.tsx`
- Test: `src/features/title/player-stage.test.tsx`
- Modify: `src/features/title/player-dialog.tsx`
- Test: `src/features/title/player-dialog.native-fallback.test.tsx`

**Interfaces:**
- Produces:
  ```ts
  export interface PlayerStageProps {
    mode: 'resolving' | 'failed';
    title: string;
    episodeLabel?: string | null | undefined;
    artworkUrl?: string | null | undefined;
    sourceLabel: string | null | undefined;
    slow?: boolean | undefined;
    onCancel?: (() => void) | undefined;
    onRetry?: (() => void) | undefined;
    onChooseSource?: (() => void) | undefined;
    onBack?: (() => void) | undefined;
  }
  ```

- [ ] **Step 1: Write the failing stage tests**

```ts
it('names the source while connecting', () => {
  render(<PlayerStage mode="resolving" title="Fight Club" sourceLabel="Wattson" />);
  expect(screen.getByText(/Connecting to Wattson/)).toBeInTheDocument();
});

it('shows the slow hint and source actions after 15 seconds', () => {
  // render with slow; expect strings.title.slowSource, "Choose another source", "Cancel"
});

it('uses generic failure copy when no source is named', () => {
  render(<PlayerStage mode="failed" title="Fight Club" sourceLabel={null} />);
  expect(screen.getByText(strings.title.noSourceWorked)).toBeInTheDocument();
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pnpm exec vitest run src/features/title/player-stage.test.tsx`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the stage and integrate it**

- `player-stage.tsx`: media stage with optional artwork background, title/episode, spinner/status, slow hint and actions. Use media tokens. No raw error strings.
- `player-dialog.tsx`: when `nativeCapable` and open and not playing and not fallback, render the resolving stage; when `nativeUnavailable`, render the failed stage with `sourceDisplay`'s pinned/generic label. Keep the iframe fallback cards untouched.
- Add `NATIVE_SLOW_MS = 15_000`; reset the timer on `nativePhase`, `open`, `attempt`.
- Stage actions: cancel closes the player, retry calls `retry`, choose source opens the panel, back closes.
- Remove the old `nativeUnavailable` overlay and the native loading pill.

- [ ] **Step 4: Run the tests**

Run: `pnpm exec vitest run src/features/title/player-stage.test.tsx src/features/title/player-dialog.native-fallback.test.tsx src/features/title/player-dialog.test.tsx`
Expected: PASS.

---

### Task 9: Source panel with preference and actual source

**Files:**
- Modify: `src/features/title/player-panel.tsx`
- Create: `src/features/title/player-panel.test.tsx`
- Modify: `src/features/title/player-dialog.tsx`
- Test: `src/features/title/player-dialog.test.tsx`

**Interfaces:**
- `PlayerSidePanelProps` gains:
  ```ts
  activeServerLabel?: string | null | undefined;
  switching?: boolean | undefined;
  ```
- PlayerButton passes `activeServerLabel={playbackState.lane ? serverLabel(playbackState.lane.provider) : null}` and `switching={nativePhase === 'resolving'}`.

- [ ] **Step 1: Write the failing panel tests**

```ts
it('shows the preference and what is actually playing', () => {
  renderWithProviders(<PlayerSidePanel ... server="auto" activeServerLabel="Wattson" />);
  expect(screen.getByRole('button', { name: /Source/ })).toHaveTextContent(/Auto/);
  expect(screen.getByText(/Playing from Wattson/)).toBeInTheDocument();
});

it('disables the source control and announces a switch', () => {
  renderWithProviders(<PlayerSidePanel ... switching activeServerLabel="Wattson" />);
  expect(screen.getByRole('button', { name: /Source/ })).toBeDisabled();
  expect(screen.getByText(/Switching to/)).toBeInTheDocument();
});

it('changes the server from the menu', () => { ... expect(onServerChange).toHaveBeenCalledWith('vidnest'); });

it('labels spoilers by the action', () => {
  // when shown, button reads Hide spoilers; click, reads Show spoilers
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pnpm exec vitest run src/features/title/player-panel.test.tsx`
Expected: FAIL — file/module missing.

- [ ] **Step 3: Implement the source menu and copy**

- Replace the native `<select>` with a Radix DropdownMenu: trigger row labeled `Source`, value = selected option (`Auto (Wattson)` when Auto + active); radio items for `servers`; disabled while `switching`; status line `Playing from …` when known; `Switching to …` while resolving.
- Add `strings.title.sourceHint` under the control.
- Spoilers button: `aria-pressed={spoilers}`; label/icon use `hideSpoilers` when true and `showSpoilers` when false.
- Pass the new props from `player-dialog.tsx`.

- [ ] **Step 4: Run the tests**

Run: `pnpm exec vitest run src/features/title/player-panel.test.tsx src/features/title/player-dialog.test.tsx`
Expected: PASS.

---

### Task 10: Mobile caption sheet reachability

**Files:**
- Modify: `src/features/title/player-mobile-deck.tsx`
- Test: `src/features/title/player-mobile-deck.test.tsx`

**Interfaces:**
- Consumes: `SubtitleOffsetBar`, `SubtitleStyleControls` from Task 5.
- Produces: a Tracks/Style segmented control at the top of the captions tab, and a fixed offset bar above the Done button.

- [ ] **Step 1: Write the failing mobile tests**

```ts
it('switches between Tracks and Style without scrolling to the bottom', () => {
  // open Subtitles; click the Style tab; expect the font-size slider
});

it('pins the offset bar outside the caption scroll area', () => {
  // open Subtitles; expect the offset slider; expect its closest('[data-caption-scroll]') to be null;
  // expect a track row to be inside the scroll area
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pnpm exec vitest run src/features/title/player-mobile-deck.test.tsx`
Expected: FAIL on the new assertions.

- [ ] **Step 3: Implement the mobile changes**

- Add a two-button segmented control under the sheet header when `tab === 'captions'`: Tracks / Style, switching `captionView`.
- Remove the appearance button, the offset block and the Sync button from `CaptionsPanel`; keep Off/in-video/online and Try next. The pinned offset bar owns Sync.
- Add `data-caption-scroll` to the sheet's scroll container.
- Render `<SubtitleOffsetBar controller={subtitles} onSync={() => subtitles.syncAt(clock.read().current)} variant="mobile" stepMs={1000} />` in a `shrink-0 border-t` footer shown for `tab === 'captions'`, above the Done footer.
- Remove the back button from `AppearancePanel`; the top tabs own navigation.
- Do not change the deck's gestures, transport or sheet dimensions.

- [ ] **Step 4: Run the tests**

Run: `pnpm exec vitest run src/features/title/player-mobile-deck.test.tsx src/features/title/native-player.mobile.test.tsx`
Expected: PASS.

---

### Task 11: Seek-bar variant, cleanup and full gate

**Files:**
- Modify: `src/features/title/player-timeline.tsx`
- Modify: `src/features/title/native-player.tsx`
- Test: `src/features/title/player-timeline.test.tsx`
- Test: all player tests

- [ ] **Step 1: Write the failing timeline test**

```ts
it('keeps the default seek bar thumb visible and adds a desktop hit area variant', () => {
  // render SeekBar with variant undefined: current thumb classes
  // render with variant="desktop": container has a 24px hit area and the thumb uses opacity transitions
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm exec vitest run src/features/title/player-timeline.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement the variant and remove dead code**

- `SeekBar` gains `variant?: 'default' | 'desktop'`; default output stays as today; desktop adds the 24 px hit area and hover/drag thumb.
- `PlayerControls` passes `variant="desktop"`; the mobile deck keeps the default.
- Remove unused imports, state, constants and strings left behind by the old menus; run ESLint to find them.
- Ensure no player code uses app-surface tokens over video; use media tokens.
- Check `strings.en.ts`/`strings.ar.ts` for unused new keys only if typecheck flags them.

- [ ] **Step 4: Run the full gate**

Run: `pnpm check`
Expected: renderer + Electron typecheck pass, ESLint reports zero warnings, Vitest passes.

- [ ] **Step 5: Manual smoke on the web preview**

Run: `pnpm dev:web`
Expected: the app compiles with no TypeScript/Tailwind errors. The browser preview's player is the iframe fallback, so use the component tests for the native chrome; do not change provider logic to force the native surface.

---

## Self-Review Notes

- Spec coverage: header (3), transport/settings (4), subtitles (5), pointer (6), keyboard/escape/help/auto-hide (7), stages (8), source panel (9), mobile (10), timeline/cleanup (11).
- No task changes `session.ts`, providers, repository, database, Electron main or CSP.
- Types moved in Task 4 are consumed by Tasks 5, 7 and 11; names are consistent (`PlayerQuality`, `QualityLevel`, `AudioOption`).
- Review Focus items each have an owning task and a test.
- No git commits: the workspace is not a git repository; checkpoints are test/typecheck runs.
