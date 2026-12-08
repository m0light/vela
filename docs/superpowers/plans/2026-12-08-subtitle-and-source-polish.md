# Native player subtitle and source polish — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Apply the six approved native-player fixes: ±0.1/±0.5 subtitle nudges, a stable track list, no “Saved for this file” line, a source pill that follows manual server choice, screen-relative subtitle size/position presets, and a subtitle background preset.

**Architecture:** Keep the existing subtitle controller, player session, and settings provider. Replace the raw appearance ranges with enum presets in `src/lib/subtitles/appearance.ts` and render them with CSS `clamp(…vh…)` values; remove the preference/synced ranking boosts; make `sourceDisplay` prefer the pinned server while keeping the actual lane in its detail.

**Tech Stack:** React 19, TypeScript, zod settings, Tailwind v4 tokens, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-08-subtitle-and-source-polish-design.md`

## Global Constraints

- Add every new string to `src/lib/i18n/strings.en.ts` and `src/lib/i18n/strings.ar.ts`; `stringsAr` is typed as `Strings`.
- Use existing media tokens (`--media-scrim`, `--media-scrim-heavy`, `--media-text-shadow`); do not add raw colours in components.
- Settings live in `src/lib/settings/schema.ts`; each key persists independently.
- Run `pnpm exec vitest run <files>` for focused tests and `pnpm check` at the end.
- This workspace is not a git repository; skip commit steps.
- Optional settings fields that may be `undefined` use `?: T | undefined` (project tsconfig).

---

### Task 1: Offset nudges at ±0.1 s and ±0.5 s

**Files:**
- Modify: `src/lib/subtitles/offset.ts:7-8`
- Modify: `src/features/subtitles/subtitle-menu.tsx:279-356`
- Modify: `src/features/title/player-mobile-deck.tsx:926-932`
- Modify: `src/lib/i18n/strings.en.ts:663-664`
- Modify: `src/lib/i18n/strings.ar.ts:654-655`
- Test: `src/features/title/player-subtitles-panel.test.tsx`

**Interfaces:**
- Consumes: `SubtitleOffsetBar({ controller, onSync, variant?, showTryNext?, compact? })` and `SubtitleController.nudgeOffsetMs(deltaMs)`.
- Produces: no exported API change; `SUBTITLE_OFFSET_LARGE_STEP_MS` becomes `500`.

- [ ] **Step 1: Write the failing test**

In `player-subtitles-panel.test.tsx`, add:

```tsx
it('nudges the offset by 0.1 s and 0.5 s', () => {
  const subtitles = controller();
  renderWithProviders(panel(subtitles));

  fireEvent.click(screen.getByRole('button', { name: '−0.5 s' }));
  fireEvent.click(screen.getByRole('button', { name: '−0.1 s' }));
  fireEvent.click(screen.getByRole('button', { name: '+0.1 s' }));
  fireEvent.click(screen.getByRole('button', { name: '+0.5 s' }));

  expect(subtitles.nudgeOffsetMs).toHaveBeenNthCalledWith(1, -500);
  expect(subtitles.nudgeOffsetMs).toHaveBeenNthCalledWith(2, -100);
  expect(subtitles.nudgeOffsetMs).toHaveBeenNthCalledWith(3, 100);
  expect(subtitles.nudgeOffsetMs).toHaveBeenNthCalledWith(4, 500);
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm exec vitest run src/features/title/player-subtitles-panel.test.tsx`
Expected: FAIL — no button named `−0.5 s`.

- [ ] **Step 3: Implement**

In `offset.ts`, set `SUBTITLE_OFFSET_LARGE_STEP_MS = 500` and update its comment to say “Shift-held step and the ±0.5 s nudge buttons”.

In `subtitle-menu.tsx`:
- Remove the `stepMs` prop, default handling, `stepSeconds`, and the `stepMs` argument in the mobile deck caller.
- Build the five-button grid with `grid-cols-5`:
  - `−0.5 s` → `controller.nudgeOffsetMs(-SUBTITLE_OFFSET_LARGE_STEP_MS)`
  - `−0.1 s` → `controller.nudgeOffsetMs(-SUBTITLE_OFFSET_STEP_MS)`
  - Reset → `controller.setOffsetMs(0)`
  - `+0.1 s` → `controller.nudgeOffsetMs(SUBTITLE_OFFSET_STEP_MS)`
  - `+0.5 s` → `controller.nudgeOffsetMs(SUBTITLE_OFFSET_LARGE_STEP_MS)`
  Label with `Math.abs(ms) / 1000` and `strings.subtitles.secondsUnit`.
- Keep the slider step at `SUBTITLE_OFFSET_STEP_MS / 1000`.

In `player-mobile-deck.tsx`, delete `stepMs={1000}`.

Update shortcut copy in both dictionaries:
- `subtitleOffsetFar`: `'Subtitles earlier / later by 0.5 s'` / `'تقديم / تأخير الترجمة 0.5 ث'`.

- [ ] **Step 4: Run tests**

Run: `pnpm exec vitest run src/features/title/player-subtitles-panel.test.tsx src/features/title/player-mobile-deck.test.tsx`
Expected: PASS.

---

### Task 2: Keep the online track list in place when a file is selected

**Files:**
- Modify: `src/lib/subtitles/ranking.ts:18-25,52-98`
- Modify: `src/features/subtitles/use-player-subtitles.ts:235-260`
- Test: `src/lib/subtitles/ranking.test.ts`
- Test: `src/features/subtitles/use-player-subtitles.test.tsx`

**Interfaces:**
- `SubtitleRankingContext` loses `preferredTrackId` and `syncedTrackIds`.
- `rankOnlineTracks(tracks, { titles, year })` keeps language → score → source order.
- `usePlayerSubtitles` keeps `preferredTrackId` and `syncedTrackIds` for auto-selection and badges, but does not pass them to the ranker.

- [ ] **Step 1: Write the failing test**

In `use-player-subtitles.test.tsx`, add a test near the other selection tests:

```tsx
it('keeps the online list order when the viewer selects another file', async () => {
  const platform = createTestPlatform({ subtitles: createTwoArabicAdapter() });
  const { result } = renderHook(() => usePlayerSubtitles({ media, embeddedTracks: [] }), {
    wrapper: wrapper(platform),
  });

  await waitFor(() => expect(result.current.activeTrack?.id).toBe('opensubtitles:41'));
  expect(result.current.onlineTracks.map((track) => track.id)).toEqual([
    'opensubtitles:41',
    'opensubtitles:42',
  ]);

  await act(async () => {
    await result.current.select('opensubtitles:42');
  });

  await waitFor(() => expect(result.current.activeTrack?.id).toBe('opensubtitles:42'));
  expect(result.current.onlineTracks.map((track) => track.id)).toEqual([
    'opensubtitles:41',
    'opensubtitles:42',
  ]);
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm exec vitest run src/features/subtitles/use-player-subtitles.test.tsx -t "keeps the online list order"`
Expected: FAIL — after selecting `opensubtitles:42` the list starts with 42.

- [ ] **Step 3: Implement**

In `ranking.ts`, remove the two context fields and their score/sort boosts. Keep the language, release/year, downloads, and original-order sort. Update the module comment to say the list order is a search aid, never a selection aid.

In `use-player-subtitles.ts`, delete `rankingPreferredTrackId` and `rankingSyncedTrackIds`, and call:

```ts
return rankOnlineTracks([...rawOnlineTracks, ...cachedOnly], {
  titles: rankedTitles,
  year,
});
```

Keep `preferredTrackId`, `savedTrackIds`, `syncedTrackIds`, and the auto-selection effect unchanged.

Update `ranking.test.ts`: remove the “preferred track first” and “previously synced track” tests; keep the language, title/year, and tie-order tests.

- [ ] **Step 4: Run tests**

Run: `pnpm exec vitest run src/lib/subtitles/ranking.test.ts src/features/subtitles/use-player-subtitles.test.tsx`
Expected: PASS.

---

### Task 3: Remove “Saved for this file”

**Files:**
- Modify: `src/features/subtitles/subtitle-menu.tsx:295-381`
- Modify: `src/lib/i18n/strings.en.ts:722`
- Modify: `src/lib/i18n/strings.ar.ts:713`
- Test: `src/features/title/player-subtitles-panel.test.tsx`

**Interfaces:**
- `SubtitleOffsetBar` no longer reads `syncedTrackIds` and renders no saved-state paragraph.

- [ ] **Step 1: Write the failing test**

In `player-subtitles-panel.test.tsx`, add:

```tsx
it('does not repeat the saved-for-this-file note in the offset footer', () => {
  renderWithProviders(
    panel(
      controller({
        activeTrack: controller().onlineTracks[0] ?? null,
        syncedTrackIds: ['online-1'],
      }),
    ),
  );

  expect(screen.queryByText('Saved for this file')).not.toBeInTheDocument();
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm exec vitest run src/features/title/player-subtitles-panel.test.tsx -t "saved-for-this-file"`
Expected: FAIL — the note is rendered.

- [ ] **Step 3: Implement**

Remove `saved` from the `SubtitleOffsetBar` destructuring and delete its JSX block. Remove the now-unused `subtitles.saved` key from both dictionaries.

- [ ] **Step 4: Run tests**

Run: `pnpm exec vitest run src/features/title/player-subtitles-panel.test.tsx`
Expected: PASS.

---

### Task 4: Source pill follows the manually picked server

**Files:**
- Modify: `src/features/title/player-source.ts:27-50`
- Modify: `src/features/title/player-panel.tsx:143-158`
- Test: `src/features/title/player-source.test.ts`
- Test: `src/features/title/player-panel.test.tsx`

**Interfaces:**
- `sourceDisplay(input)` keeps `{ phase, laneProvider, preferredServer }`.
- Pinned preference: label = pinned server; state = `playing` when phase is `playing`, otherwise `connecting`; detail = “Playing from {lane}” only when the playing lane differs; `fallback` keeps the pinned label + unavailable detail.
- Auto: label = resolved lane while present, otherwise “Choosing source…” / “No source worked”.
- `PlayerSidePanel` switching line: manual `server` → chosen preference label; `auto` → `activeServerLabel ?? preferenceLabel`.

- [ ] **Step 1: Write failing tests**

Replace the first `sourceDisplay` test with:

```ts
it('names the pinned server and reports a different playing lane', () => {
  expect(
    sourceDisplay({ phase: 'playing', laneProvider: 'vidy.st', preferredServer: 'vidsrc.pm' }),
  ).toMatchObject({
    label: 'Wraith',
    detail: strings.title.playingFrom.replace('{server}', 'Wattson'),
    state: 'playing',
  });
});

it('names the playing lane under auto', () => {
  expect(
    sourceDisplay({ phase: 'playing', laneProvider: 'vidy.st', preferredServer: 'auto' }),
  ).toMatchObject({ label: 'Wattson', state: 'playing' });
});
```

In `player-panel.test.tsx`, add:

```tsx
it('names the chosen server while switching', () => {
  renderWithProviders(
    panel({ server: 'vidy', switching: true, activeServerLabel: null }),
  );

  expect(screen.getByText('Switching to Wraith…')).toBeInTheDocument();
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `pnpm exec vitest run src/features/title/player-source.test.ts src/features/title/player-panel.test.tsx`
Expected: FAIL — pinned server is not used for the label; manual switching falls back to “Auto”.

- [ ] **Step 3: Implement**

In `sourceDisplay`, compute `pinned` first. Return the pinned label for `resolving`, `playing`, and `fallback`; when playing from a different lane, detail is `playingFrom`. Keep the Auto branches as they are.

In `PlayerSidePanel`, compute:

```ts
const switchingLabel =
  server === AUTO_SERVER ? (activeServerLabel ?? preferenceLabel) : preferenceLabel;
```

and use it in `strings.title.switchingTo`. Leave `Playing from …` based on `activeServerLabel`.

- [ ] **Step 4: Run tests**

Run: `pnpm exec vitest run src/features/title/player-source.test.ts src/features/title/player-panel.test.tsx src/features/title/player-dialog.test.tsx`
Expected: PASS.

---

### Task 5: Screen-relative size, position, and background presets

**Files:**
- Modify: `src/lib/subtitles/appearance.ts`
- Modify: `src/lib/subtitles/index.ts`
- Modify: `src/lib/settings/schema.ts`
- Modify: `src/features/subtitles/subtitle-overlay.tsx:144-168`
- Modify: `src/features/subtitles/subtitle-menu.tsx:396-547`
- Modify: `src/features/settings/sections/subtitles-section.tsx`
- Modify: `src/lib/i18n/strings.en.ts`
- Modify: `src/lib/i18n/strings.ar.ts`
- Test: `src/features/title/player-subtitles-panel.test.tsx`
- Test: `src/features/title/player-mobile-deck.test.tsx`
- Test: `src/features/settings/settings-screen.test.tsx`

**Interfaces:**
- `appearance.ts` exports:
  - `SUBTITLE_SIZE_IDS = ['small', 'medium', 'large', 'xlarge'] as const`
  - `SubtitleSize`, `SUBTITLE_DEFAULT_SIZE = 'medium'`
  - `SUBTITLE_SIZES: readonly { id; css; previewPx }[]`
  - `subtitleSizeCss(id)`, `subtitleSizePreviewPx(id)`
  - `SUBTITLE_POSITION_IDS = ['bottom', 'lower', 'middle'] as const`
  - `SubtitlePosition`, `SUBTITLE_DEFAULT_POSITION = 'bottom'`
  - `SUBTITLE_POSITIONS: readonly { id; css; previewBottomPx }[]`
  - `subtitlePositionCss(id)`, `subtitlePositionPreviewPx(id)`
  - `SUBTITLE_BACKGROUND_IDS = ['none', 'soft', 'solid'] as const`
  - `SubtitleBackground`, `SUBTITLE_DEFAULT_BACKGROUND = 'none'`
  - `subtitleBackgroundStyle(id): { backgroundColor?: string; padding?: string; borderRadius?: string; textShadow: string }`
- Settings fields: `subtitleSize`, `subtitlePosition`, `subtitleBackground`.
- Strings: `subtitles.sizes.{small,medium,large,xlarge}`, `subtitles.positions.{bottom,lower,middle}`, `subtitles.background`, `subtitles.backgrounds.{none,soft,solid}`, `settings.subtitleBackground`.

- [ ] **Step 1: Write failing tests**

In `player-subtitles-panel.test.tsx`, replace the slider assertion in the Style test:

```tsx
expect(screen.getByRole('group', { name: strings.subtitles.fontSize })).toBeInTheDocument();
expect(screen.getByRole('group', { name: strings.subtitles.position })).toBeInTheDocument();
expect(screen.getByRole('group', { name: strings.subtitles.background })).toBeInTheDocument();
```

Add:

```tsx
it('stores the chosen size, position, and background', async () => {
  const user = userEvent.setup();
  const { platform } = renderWithProviders(panel(controller()));

  await user.click(screen.getByRole('tab', { name: strings.subtitles.style }));
  await user.click(screen.getByRole('button', { name: strings.subtitles.sizes.large }));
  await user.click(screen.getByRole('button', { name: strings.subtitles.positions.middle }));
  await user.click(screen.getByRole('button', { name: strings.subtitles.backgrounds.solid }));

  await waitFor(async () => {
    expect(await platform.db.settings.get('subtitleSize')).toBe('"large"');
    expect(await platform.db.settings.get('subtitlePosition')).toBe('"middle"');
    expect(await platform.db.settings.get('subtitleBackground')).toBe('"solid"');
  });
});
```

In `player-mobile-deck.test.tsx`, replace the font-size slider assertion with:

```tsx
expect(screen.getByRole('group', { name: strings.subtitles.fontSize })).toBeInTheDocument();
```

In `settings-screen.test.tsx`, replace the font-size persistence test with:

```tsx
it('persists subtitle size from the Subtitles section', async () => {
  const user = userEvent.setup();
  const { platform } = renderWithProviders(<SettingsScreen />, {
    route: '/settings?tab=subtitles',
  });

  await user.selectOptions(screen.getByLabelText(strings.settings.subtitleFontSize), 'large');

  await waitFor(async () =>
    expect(await platform.db.settings.get('subtitleSize')).toBe('"large"'),
  );
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `pnpm exec vitest run src/features/title/player-subtitles-panel.test.tsx src/features/title/player-mobile-deck.test.tsx src/features/settings/settings-screen.test.tsx`
Expected: FAIL — no option groups / settings keys.

- [ ] **Step 3: Implement the appearance module**

In `appearance.ts`, delete the six px constants. Add the preset arrays and helpers with the exact CSS values from the spec:

```ts
small: 'clamp(15px, 2.1vh, 26px)'
medium: 'clamp(18px, 2.8vh, 34px)'
large: 'clamp(22px, 3.6vh, 44px)'
xlarge: 'clamp(27px, 4.5vh, 56px)'

bottom: 'clamp(24px, 5.5vh, 72px)'
lower: 'clamp(52px, 12vh, 150px)'
middle: 'clamp(88px, 21vh, 260px)'
```

Preview px: sizes 16 / 21 / 26 / 32; position bottoms 10 / 36 / 78.

Backgrounds:
- `none`: `{ textShadow: 'var(--media-text-shadow)' }` (label "None")
- `soft`: `{ backgroundColor: 'var(--media-scrim)', padding: '0.06em 0.5em', borderRadius: '0.35em', textShadow: 'var(--media-text-shadow)' }`
- `solid`: `{ backgroundColor: 'var(--media-scrim-heavy)', padding: '0.06em 0.5em', borderRadius: '0.35em', textShadow: 'none' }`

Update `src/lib/subtitles/index.ts` exports accordingly.

- [ ] **Step 4: Update settings schema**

Replace `subtitleFontSizePx` / `subtitlePositionPx` with:

```ts
subtitleSize: z.enum(SUBTITLE_SIZE_IDS).default(SUBTITLE_DEFAULT_SIZE),
subtitlePosition: z.enum(SUBTITLE_POSITION_IDS).default(SUBTITLE_DEFAULT_POSITION),
subtitleBackground: z.enum(SUBTITLE_BACKGROUND_IDS).default(SUBTITLE_DEFAULT_BACKGROUND),
```

- [ ] **Step 5: Render the overlay with presets**

Use `bottom: liftPx > 0 ? \`calc(${subtitlePositionCss(settings.subtitlePosition)} + ${liftPx}px)\` : subtitlePositionCss(settings.subtitlePosition)`, `fontSize: subtitleSizeCss(settings.subtitleSize)`, and spread `subtitleBackgroundStyle(settings.subtitleBackground)` onto the cue `<span>`.

- [ ] **Step 6: Rebuild the Style tab controls**

Replace the two `SubtitleRange` uses with a local `PresetGroup`:

```tsx
function PresetGroup<T extends string>({
  label,
  value,
  options,
  onChange,
  columns,
  mobile,
}: {
  label: string;
  value: T;
  options: readonly { id: T; label: string }[];
  onChange: (value: T) => void;
  columns: number;
  mobile: boolean;
}): React.JSX.Element
```

Render `role="group" aria-label={label}`, a `grid gap-1 rounded-full border border-media-border bg-media-ink/5 p-1` with inline `gridTemplateColumns: repeat(columns, minmax(0, 1fr))`, and `aria-pressed` buttons (`h-9` mobile, `h-7` desktop). Font size uses 4 columns; position and background 3.

Update the preview to use `fontSize: subtitleSizePreviewPx(settings.subtitleSize)`, spread the background style, and reset to `{ subtitleSize: 'medium', subtitlePosition: 'bottom', subtitleBackground: 'none' }`.

- [ ] **Step 7: Update the Settings section**

`SubtitlePreview` takes `size`, `position`, `background`, `fontFamily`, `color`; uses `subtitleSizePreviewPx`, `subtitlePositionPreviewPx`, and `subtitleBackgroundStyle`. Replace the two `SettingsRangeRow`s with `SettingsSelectRow`s for size, position, and background, with option labels from the new strings. Update `atDefault` and `reset`.

- [ ] **Step 8: Add strings**

Add the preset labels in both dictionaries. Update `settings.subtitlePositionHint` to remove the “in pixels” wording. Remove `subtitles.pixelUnit` if no longer referenced. Add `settings.subtitleBackground`.

- [ ] **Step 9: Run tests**

Run: `pnpm exec vitest run src/features/title/player-subtitles-panel.test.tsx src/features/title/player-mobile-deck.test.tsx src/features/settings/settings-screen.test.tsx src/features/subtitles`
Expected: PASS.

---

### Task 6: Full gate

- [ ] **Step 1: Run the full check**

Run: `pnpm check`
Expected: typecheck (renderer + Electron), ESLint with zero warnings, and all Vitest files pass.

- [ ] **Step 2: Fix any fallout**

Search for remaining references: `rg "subtitleFontSizePx|subtitlePositionPx|subtitles.saved|pixelUnit|stepMs" src`.
Expected: no matches.
