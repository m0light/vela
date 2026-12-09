# Home Hero Split Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Split the home hero into hero + Continue watching, remove the header surface, and put the same destinations in the phone header.

**Architecture:** A shared `useMediaQuery` picks the desktop home layout; the existing mobile rail stays. A new compact `ContinueRow` feeds a vertical panel beside the hero. The header drops its scroll surface and swaps the hamburger for an icon-only nav at narrow widths.

**Tech Stack:** React 19, TypeScript, Tailwind v4, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-09-home-hero-split-design.md`

## Global Constraints

- TypeScript is strict (`exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`, unused locals/params are errors). Optional props that accept `undefined` are written `prop?: T | undefined`.
- No new colour literals or tokens; use existing token utilities, `strings.*`, and the page gutter.
- Use logical spacing (`start`/`end`) so RTL mirrors.
- Do not touch the uncommitted player/title files in the working tree.
- `pnpm check` must pass at the end.

## Review Focus

- Desktop with no progress: the hero must take the full width and no empty Continue panel may appear.
- A 320–360 px phone: five destination icons, search and avatar must not cause horizontal page scrolling; the nav pill may scroll internally.
- A long hero title at 1024 px: it wraps inside the left cell and the action row never clips.
- A Continue row with no artwork: the initials fallback still renders and the row keeps its resume link.
- RTL: the band, panel and header mirror; the C mark and wordmark stay LTR.

---

### Task 1: Shared media-query hook

**Files:**
- Create: `src/lib/hooks/use-media-query.ts`
- Create: `src/lib/hooks/use-media-query.test.ts`
- Modify: `src/features/title/use-small-player.ts`

**Interfaces:**
- Produces: `useMediaQuery(query: string): boolean`; reads the current match synchronously and follows `change` events.

- [ ] **Step 1: Write the failing test**

```ts
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useMediaQuery } from './use-media-query';

afterEach(() => vi.unstubAllGlobals());

describe('useMediaQuery', () => {
  it('reads the current match and follows changes', () => {
    let listener: (() => void) | undefined;
    let matches = false;
    vi.stubGlobal('matchMedia', (query: string) => ({
      get matches() { return matches; },
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: (_: string, callback: () => void) => { listener = callback; },
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    }));

    const { result } = renderHook(() => useMediaQuery('(min-width: 1024px)'));
    expect(result.current).toBe(false);

    matches = true;
    act(() => listener?.());
    expect(result.current).toBe(true);
  });
});
```

- [ ] **Step 2: Run the test and confirm it fails**

Run: `pnpm exec vitest run src/lib/hooks/use-media-query.test.ts`
Expected: FAIL because `./use-media-query` does not exist.

- [ ] **Step 3: Implement the hook**

Move the existing body from `use-small-player.ts` into `src/lib/hooks/use-media-query.ts` and export `useMediaQuery`. In `use-small-player.ts`, import it and delete the private copy; keep `SMALL_PLAYER_QUERY`, `SHORT_PLAYER_QUERY`, `useSmallPlayer` and `useShortPlayer` unchanged.

- [ ] **Step 4: Run the test and the existing hook consumers**

Run: `pnpm exec vitest run src/lib/hooks/use-media-query.test.ts src/features/title`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/hooks/use-media-query.ts src/lib/hooks/use-media-query.test.ts src/features/title/use-small-player.ts
git commit -m "refactor: share the media query hook"
```

---

### Task 2: Compact Continue watching row

**Files:**
- Modify: `src/features/library/continue-card.tsx`
- Create: `src/features/library/continue-card.test.tsx`

**Interfaces:**
- Consumes: `ProgressRow` from `@/lib/db/types`, `resumePath`, `progressPercent`, `useTitleDetail`, `Artwork`.
- Produces: `ContinueRow(props: { row: ProgressRow; rows: readonly ProgressRow[]; nextUp?: boolean | undefined; onRemove: (rows: readonly ProgressRow[]) => void; removing: boolean }): React.JSX.Element`.

- [ ] **Step 1: Write the failing test**

```tsx
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { strings } from '@/lib/strings';
import { movie550 } from '@/test/fixtures/tmdb';
import { server } from '@/test/msw';
import { renderWithProviders } from '@/test/render';
import { ContinueRow } from './continue-card';
import type { ProgressRow } from '@/lib/db/types';

const row: ProgressRow = {
  profileId: 1, mediaType: 'movie', tmdbId: 550, season: 0, episode: 0,
  positionSeconds: 300, durationSeconds: 600, updatedAt: '2026-12-09T00:00:00.000Z',
};

describe('ContinueRow', () => {
  it('resumes the title and removes the saved progress', async () => {
    server.use(http.get('https://api.themoviedb.org/3/movie/550', () => HttpResponse.json(movie550)));
    const onRemove = vi.fn();
    renderWithProviders(
      <ContinueRow row={row} rows={[row]} onRemove={onRemove} removing={false} />,
    );

    expect(await screen.findByRole('link', { name: /Fight Club/ })).toHaveAttribute(
      'href', '/title/movie/550?play=1',
    );
    expect(screen.getByRole('progressbar', { name: strings.title.episodeProgress }))
      .toHaveAttribute('aria-valuenow', '50');

    await userEvent.click(
      screen.getByRole('button', { name: `${strings.library.removeProgress}: Fight Club` }),
    );
    expect(onRemove).toHaveBeenCalledWith([row]);
  });

  it('falls back to initials when the title has no artwork', async () => {
    server.use(
      http.get('https://api.themoviedb.org/3/movie/550', () =>
        HttpResponse.json({ ...movie550, backdrop_path: null, poster_path: null }),
      ),
    );
    renderWithProviders(
      <ContinueRow row={row} rows={[row]} onRemove={() => undefined} removing={false} />,
    );

    expect(await screen.findByRole('link', { name: /Fight Club/ })).toBeInTheDocument();
    expect(screen.getByText('FC')).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run the test and confirm it fails**

Run: `pnpm exec vitest run src/features/library/continue-card.test.tsx`
Expected: FAIL because `ContinueRow` is not exported.

- [ ] **Step 3: Implement `ContinueRow`**

Add it beside `ContinueCard` in `continue-card.tsx`. Reuse `rowMeta`, `watchedLabel`, `ArtworkFallback` and `MediaProgress`.

- Root: `<div className="group/row relative min-w-0">`.
- Link: `to={resumePath(row)}`, `flex items-center gap-3 rounded-lg p-1.5` with `hover:bg-bg-hover` and the standard focus ring.
- Thumb: `div` with `relative aspect-video w-28 shrink-0 overflow-hidden rounded-md bg-media-art`; `Artwork size="w300" srcSizes={['w300','w500']} sizes="112px"`; `media-scrim-bottom` overlay; a 32 px play medallion; progress bar at the bottom unless `nextUp`.
- Copy: title `line-clamp-2 text-small font-medium leading-snug text-text`; meta `text-caption text-muted`; watched count `text-caption text-faint`; `{Math.round(percent)}%` or `strings.library.upNext`.
- Remove: a small `X` button with `aria-label={`${strings.library.removeProgress}: ${title}`}`, disabled by `removing`, visible on hover/focus and at pointer-coarse widths. Omit it when `nextUp` is true.
- Loading: two skeleton bars beside a `w-28` shimmer thumbnail.

- [ ] **Step 4: Run the test and confirm it passes**

Run: `pnpm exec vitest run src/features/library/continue-card.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/features/library/continue-card.tsx src/features/library/continue-card.test.tsx
git commit -m "feat: add compact continue watching rows"
```

---

### Task 3: Transparent header and phone navigation

**Files:**
- Modify: `src/components/layout/app-header.tsx`
- Modify: `src/components/layout/app-header.test.tsx`
- Modify: `src/components/layout/app-shell.test.tsx`
- Delete: `src/components/layout/nav-menu.tsx`

**Interfaces:**
- Consumes: `useMediaQuery` is not needed here; the nav switches with CSS breakpoints.
- Produces: no new exports; `AppHeader` keeps its name and `data-header` attribute.

- [ ] **Step 1: Update the header tests**

In `app-header.test.tsx` delete the two compact-menu tests and add:

```tsx
it('shows every destination directly in the bar on narrow screens', () => {
  renderHeader('/tv');
  const nav = screen.getByRole('navigation', { name: strings.nav.primary });
  expect(nav).not.toHaveClass('hidden');
  for (const item of primaryNav()) {
    expect(within(nav).getByRole('link', { name: item.label })).toBeInTheDocument();
  }
});
```

Import `primaryNav` from `./navigation`. Keep the active-destination, search, brand and account tests.

In `app-shell.test.tsx` replace `switches the header to its solid scrolled surface` with:

```tsx
it('keeps the header transparent over scrolled content', async () => {
  renderShell();
  await screen.findByText('Home content');
  const main = document.getElementById('main-content');
  const header = document.querySelector<HTMLElement>('[data-header]');
  if (!main) throw new Error('main-content missing');
  if (!header) throw new Error('header missing');
  const surfaces = ['bg-surface/90', 'bg-surface/80', 'shadow-card', 'border-b', 'backdrop-blur-xl'];

  for (const className of surfaces) expect(header).not.toHaveClass(className);
  main.scrollTop = 400;
  fireEvent.scroll(main);
  for (const className of surfaces) expect(header).not.toHaveClass(className);
});
```

- [ ] **Step 2: Run the tests and confirm they fail**

Run: `pnpm exec vitest run src/components/layout/app-header.test.tsx src/components/layout/app-shell.test.tsx`
Expected: FAIL (hamburger still present; header still gains `bg-surface/90` on scroll).

- [ ] **Step 3: Simplify the bar surface**

In `app-header.tsx` remove `useScrolled`, the `scrolled` value and `data-scrolled`. Root classes become exactly:

```
pointer-events-none absolute inset-x-0 top-0 z-header
```

Keep `data-header=""`, `header-enter`, `pointer-events-auto`, `h-topbar`, `max-w-content` and `px-page`. Delete the `border-b`/`bg-*`/`shadow-*`/`transition-*` classes and the `cn` branch.

- [ ] **Step 4: Make the nav responsive**

- Grid: `grid-cols-[auto_minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]`.
- Brand: `BrandWordmark` becomes `hidden lg:block`; the C mark stays.
- Nav: remove `hidden md:block`; keep `col-start-2 min-w-0 justify-self-center`.
- Container: add `max-w-full no-scrollbar overflow-x-auto`.
- Each `NavLink`: add `aria-label={item.label}`, change width/padding to `h-9 w-8 justify-center px-0 md:w-auto md:gap-2 md:px-3.5`. Wrap the label in `<span className="hidden md:inline">`.
- Delete the `NavMenu` import and `<NavMenu items={items} />`; delete `nav-menu.tsx`.
- Keep the search pill/icon and account link unchanged.

- [ ] **Step 5: Run the tests and confirm they pass**

Run: `pnpm exec vitest run src/components/layout/app-header.test.tsx src/components/layout/app-shell.test.tsx`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/components/layout/app-header.tsx src/components/layout/app-header.test.tsx src/components/layout/app-shell.test.tsx
git rm src/components/layout/nav-menu.tsx
git commit -m "feat: floating header with phone navigation"
```

---

### Task 4: Home hero split

**Files:**
- Modify: `src/components/media/hero-carousel.tsx`
- Modify: `src/routes/home.tsx`
- Modify: `src/routes/home.test.tsx`

**Interfaces:**
- Consumes: `useMediaQuery` (Task 1), `ContinueRow` (Task 2), `ContinueEntry`, `ProgressRow`.
- Produces: `HeroCarousel({ items, headingLevel, className })` where `className?: string | undefined` is merged into the root `<section>`; the component no longer applies `bleed-page` or `HERO_HEIGHT` itself.

- [ ] **Step 1: Write the failing home tests**

Add `vi.unstubAllGlobals()` to the existing `afterEach`. Add a helper and two tests:

```tsx
function stubLargeViewport(): void {
  vi.stubGlobal('matchMedia', (query: string): MediaQueryList => ({
    matches: query === '(min-width: 1024px)',
    media: query, onchange: null,
    addListener: () => undefined, removeListener: () => undefined,
    addEventListener: () => undefined, removeEventListener: () => undefined,
    dispatchEvent: () => false,
  }));
}

it('puts continue watching beside the hero on large screens', async () => {
  vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
  vi.stubEnv('VELA_TMDB_API_KEY', '');
  catalogHandlers();
  stubLargeViewport();
  const platform = createTestPlatform({ tmdbSource: 'builtin' });
  await platform.db.progress.upsert({
    profileId: 1, mediaType: 'movie', tmdbId: -9001, season: 0, episode: 0,
    positionSeconds: 120, durationSeconds: 600,
  });

  renderWithProviders(<HomePage />, { platform });

  const heading = await screen.findByRole('heading', {
    level: 2, name: strings.home.continueWatching,
  });
  const panel = heading.closest('[data-home-continue="panel"]');
  expect(panel).not.toBeNull();
  expect(await within(panel as HTMLElement).findByRole('link', { name: /The General/ })).toBeInTheDocument();
});

it('lets the hero take the full width when nothing is in progress', async () => {
  vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
  vi.stubEnv('VELA_TMDB_API_KEY', '');
  catalogHandlers();
  stubLargeViewport();

  renderWithProviders(<HomePage />, { platform: createTestPlatform({ tmdbSource: 'builtin' }) });

  await screen.findByRole('heading', { level: 2, name: strings.home.popularMovies });
  expect(screen.queryByRole('heading', { level: 2, name: strings.home.continueWatching })).toBeNull();
  expect(document.querySelector('[data-home-continue="panel"]')).toBeNull();
});
```

- [ ] **Step 2: Run the home tests and confirm the new ones fail**

Run: `pnpm exec vitest run src/routes/home.test.tsx`
Expected: FAIL (no panel marker; continue rail still used at large width).

- [ ] **Step 3: Make `HeroCarousel` fill its cell**

- Add `className?: string | undefined` to `HeroCarouselProps`.
- Root sections (empty state and normal state) use `cn('relative isolate flex flex-col justify-end overflow-hidden bg-media-deep', className)` and drop `bleed-page`/`HERO_HEIGHT`.
- Update the backdrop `sizes` to `(max-width: 1023px) 100vw, (max-width: 1600px) 66vw, 1100px`.

- [ ] **Step 4: Add the desktop panel and layout switch in `home.tsx`**

- `const isLarge = useMediaQuery('(min-width: 1024px)');`
- `const split = isLarge && (continueNow.entries.length > 0 || continueNow.isLoading);`
- Wrap the hero (and its loading skeleton) in:
  `<div className={cn(split && 'lg:grid lg:grid-cols-[minmax(0,1fr)_clamp(320px,32%,460px)] lg:gap-4')}>`.
- Hero className: `split ? 'min-h-[380px] rounded-lg' : 'bleed-page ' + HERO_HEIGHT` (use `cn`).
- Skeleton: when `split`, `min-h-[380px] rounded-lg`; otherwise `bleed-page` + `HERO_HEIGHT`.
- Render `<HomeContinuePanel … />` only when `split`.
- Render the existing `ContinueRail` only when `!isLarge`.
- Add `HomeContinuePanel` and `ContinueRowSkeleton` in `home.tsx`:

```tsx
function HomeContinuePanel({ entries, isLoading, onRemove, removing }: {
  entries: ContinueEntry[];
  isLoading: boolean;
  onRemove: (rows: readonly ProgressRow[]) => void;
  removing: boolean;
}): React.JSX.Element
```

- `<section data-home-continue="panel" aria-labelledby="home-continue-heading" className="flex min-h-0 flex-col pt-topbar">`.
- Header `mt-3 mb-4 flex h-control-lg items-center justify-between gap-3`; `<h2 id="home-continue-heading" className="text-h3 font-semibold text-text">`; "See all" link to `/library?tab=continue` styled like `Rail`'s.
- Body `flex flex-col gap-2`; show three `ContinueRowSkeleton` while loading, else `entries.slice(0, 3)` as `ContinueRow` with the existing `onRemove`/`removing`.
- `ContinueRowSkeleton`: `aria-hidden` row with `aspect-video w-28 shrink-0 rounded-md skeleton-shimmer` and two text shimmers.

- [ ] **Step 5: Run the home tests and confirm they pass**

Run: `pnpm exec vitest run src/routes/home.test.tsx src/features/library/continue-card.test.tsx`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/components/media/hero-carousel.tsx src/routes/home.tsx src/routes/home.test.tsx
git commit -m "feat: split the home hero with continue watching"
```

---

### Task 5: Full gate and visual acceptance

**Files:** none.

- [ ] **Step 1: Run the full check**

Run: `pnpm check`
Expected: renderer + Electron typecheck, ESLint with zero warnings, all Vitest files pass.

- [ ] **Step 2: Verify in the browser preview**

Run: `pnpm dev:web`. At 1440 px with a progress entry, confirm the 2/3 hero + 1/3 Continue panel, the transparent header, and the "See all" target. Check a long Arabic or English title in the hero and confirm it wraps without clipping the action row. At 390 px and a 360 px emulated width, confirm the C mark left, icon-only nav centre, search + avatar right, and no page-level horizontal scroll. Switch the interface language to Arabic and confirm the band, rows and header mirror while the C mark/wordmark stay LTR. Scroll a long page and confirm the header gains no surface.

- [ ] **Step 3: Commit any acceptance fixes**

```bash
git add -A
git commit -m "fix: home split acceptance polish"
```
