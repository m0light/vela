# Top Navigation Bar — Design

**Date:** 2026-12-08
**Status:** Draft for approval
**Scope:** `AppDock` (bottom floating capsule) becomes `AppHeader`, a full-width glass bar over the top of the page. The shell's content offset, the compact nav menu's drop direction, toast offset and the docs rows that describe the dock change with it. No route, data, playback or settings behaviour changes.

## 1. Intent

The reference the user supplied is a top navigation bar: brand mark and wordmark on the left, one translucent rounded container holding icon+label destinations in the middle, a search field and a circular account control on the right. The current dock is the opposite shape — a floating capsule on the bottom edge with text-only links.

Agreed with the user: **the bar overlays the page** (transparent glass, artwork and posters scroll underneath), rather than sitting above the content. The brand is our own CeeMax lockup, not the reference's logo.

## 2. Why

- The bottom capsule hides destinations below `md` behind a menu and puts identity in a pill that reads as a control; the reference's bar gives the brand the full width.
- The app now has a real account concept (`useProfile`, active profile), so the reference's circular account control has something honest to show.
- A top bar frees the bottom edge for the player, toasts and mobile gesture areas.
- The home and title heroes are cinematic full-bleed artwork; a transparent top bar lets that art reach the window edge instead of starting below a toolbar.

## 3. Goals

1. One bar, 64 px (`--layout-topbar`), full width, at the top of the app shell, with `backdrop-blur` glass that strengthens once the page scrolls.
2. Left: `BrandSymbol` + `BrandWordmark` in one home link, matching the onboarding lockup.
3. Centre: every `primaryNav()` destination with its icon and label inside one rounded translucent container. The existing sliding active pill is kept.
4. Right: a search control styled as an input (opens the command palette), and a circular active-profile avatar that links to Settings.
5. Below `md`: brand, then search, compact menu and account controls; no second bar.
6. Content starts under the glass: non-hero pages clear the bar, hero pages run underneath it.
7. `pnpm check` green, tests updated, `DESIGN_TOKENS.md` accurate.

## 4. Non-goals

- A profile switcher dropdown in the header (Settings keeps profile management).
- A second live search input that duplicates the command palette.
- Re-theming the app, changing type scale, radii or adding colour literals.
- Replacing the command palette, `NavMenu` behaviour or navigation destinations.
- Changing the player: it is a full-screen surface above the shell.

## 5. Anti-goals

- A bar that reads as opaque chrome and kills the hero.
- Duplicated search paths (palette plus a separate header search page).
- Layout shift on scroll, or a bar that re-renders on scroll ticks beyond its own surface state.
- Cropping the hero differently on first load versus after scrolling.
- New tokens for values that already exist.

## 6. Approach

**A. Overlay glass bar (chosen).** Bar is absolutely positioned inside the shell's column, above the independently scrolling `main`. Glass strengthens on scroll. Faithful to the reference, keeps the hero cinematic.

**B. Static bar above content.** Simpler spacing, always legible, but reads as a toolbar and contradicts the reference's layered look. Rejected by the user in favour of A.

**C. Keep the bottom capsule, restyle it.** No.

## 7. Design

### 7.1 Anatomy

```
┌──────────────────────────────────────────────────────────────────────────┐
│  ◈ CeeMax      ( Home  Movies  Series  Anime  Library )   ⌕ Search…  (J) │  64 px, glass
└──────────────────────────────────────────────────────────────────────────┘
     left                centre container                 search    account
```

- **Shell placement.** Bar is `absolute inset-x-0 top-0 z-header`, inside `app-shell`'s column, sibling of `main`. `main` keeps `overflow-y-auto`, so the bar never scrolls with content.
- **Inner row.** `mx-auto flex h-full w-full max-w-content items-center gap-3 px-page`: left brand, `flex-1` centre nav, right actions. Centring is against the content column, not the window — with the brand and actions present, that reads as centred.
- **Height and gutter.** `h-topbar` (existing `--spacing-topbar` → `--layout-topbar: 64px`) and `px-page`. Safe-area top is already applied by the shell wrapper.

### 7.2 Glass surface

| State | Classes |
| --- | --- |
| At rest (`data-scrolled="false"`) | `bg-surface/80 backdrop-blur-xl border-b border-border` |
| Scrolled (`data-scrolled="true"`) | `bg-surface/90 backdrop-blur-xl border-b border-border shadow-card` |

`useScrolled` (threshold 12 px) keeps driving the existing `data-scrolled` attribute; only the surface classes change, so no new scroll listener and no re-render beyond the header. Transition on `background-color` and `box-shadow` with `--dur-base`/`--ease-out` as today. 80 % is the most transparency that keeps muted ink readable in both themes over a dark hero backdrop (55 % dropped light-theme nav labels to about 2.5:1 in manual acceptance); the blur and hairline still read as glass.

### 7.3 Brand

`Link to="/"`, `dir="ltr"`, `aria-label={strings.app.name}`, `flex items-center gap-2.5`.
`BrandSymbol` at 26 px + `BrandWordmark` at `h-[22px] w-auto`, both `text-text`. Wordmark is `hidden sm:block` so the mark alone leaves room for controls on narrow phones.

### 7.4 Centre navigation

Container: `hidden md:flex rounded-full border border-border bg-bg-raised/45 p-1 backdrop-blur`.
Items keep the current measured sliding indicator (`bg-accent-soft`, `h-9`), and gain the icon `primaryNav()` already carries:

- `flex h-9 items-center gap-2 rounded-full px-3.5 text-small font-medium`
- active `text-text`, inactive `text-muted hover:text-text`
- icon `size={16} aria-hidden`, `shrink-0`
- label hidden? No — label always visible from `md`, icon+label matches the reference.

RTL: the row uses logical flow, so the whole cluster mirrors; the icons are direction-neutral except `House`, which stays.

### 7.5 Search

A `<button>` that opens the command palette, styled as an input so it matches the reference:

- `hidden lg:flex h-9 w-[var(--layout-search)] items-center gap-2 rounded-full border border-border bg-bg-raised/60 px-3 text-small text-faint hover:bg-bg-hover hover:text-text`
- `Search` icon 15 px, `strings.nav.searchPlaceholder`, and `kbd` with `paletteShortcutLabel()` at `xl` only.
- Keeps `aria-label={strings.nav.search}` and `aria-keyshortcuts="Control+K Meta+K"`.
- Below `lg` the existing `IconButton` search remains.

No submit, no `/search?q=` route from the header: the palette already searches titles and navigates, and a second search entry point would fork the behaviour.

### 7.6 Account control

- Active profile initial in `size-10 rounded-full bg-[image:var(--avatar-gradient)] text-small font-semibold text-media-ink`, bordered `border border-border`; `User` icon at 16 px when there is no active profile.
- `Link to="/settings?tab=profiles"`, `aria-label={strings.nav.settings}`, `aria-current="page"` when `location.pathname` starts with `/settings`.
- Hover: `hover:border-border-strong hover:brightness-110`, focus ring unchanged.
- Settings stays reachable by name (the current test's `getByRole('link', { name: strings.nav.settings })` keeps passing) while the visual is the reference's account circle.

### 7.7 Content offset and hero passthrough

- `main` gains `pt-topbar` (`min-h-0 flex-1 overflow-y-auto px-page pt-topbar pb-20`). Because the padding is inside the scroll container, content starts below the bar at rest and slides under the glass on scroll.
- Pages whose first element is a full-bleed hero opt out with `-mt-topbar` so the art reaches the top edge: `routes/home.tsx` section, `features/title/title-hero.tsx`, `features/title/title-skeleton.tsx`. Title hero already pads its copy by `pt-24`, so nothing sits under the glass.
- Skip link: unchanged. It is `z-toast` (70) and renders above the `z-header` (30) bar when focused.

### 7.8 Compact menu and toasts

- `NavMenu` opens `side="bottom"` from the header trigger (today it opens `side="top"` for the bottom dock), and `menu-enter` gets `transform-origin: top center` so the panel rises from its trigger rather than from the page bottom.
- `AppToaster` `offset={88}` existed to clear the bottom capsule; it becomes `offset={24}` and its comment drops the dock reference.

### 7.9 Motion

- Rename `dock-enter` / `vela-dock-in` to `header-enter` / `vela-header-in`: `translateY(-8px)` → 0 and opacity, `--dur-slow`. No scale; a full-width bar should not pop.
- Reduced motion already zeroes `--dur-*`, so the bar appears instantly.
- The nav pill keeps its `transition-[transform,width]` slide.
- `menu-enter` origin becomes `top center` (see 7.8).

### 7.10 Naming

`app-dock.tsx` → `app-header.tsx`, `AppDock` → `AppHeader`, `app-dock.test.tsx` → `app-header.test.tsx`, import in `app-shell.tsx`. `data-dock` becomes `data-header`; `app-shell.test.tsx` follows. `use-scrolled.ts`, `nav-menu.tsx`, `index.css` and `App.tsx` comments that say "dock" are updated.

## 8. Files touched

| File | Change |
| --- | --- |
| `src/components/layout/app-header.tsx` *(renamed from app-dock.tsx)* | Bar layout, brand lockup, icon+label nav, search pill, profile avatar, glass states |
| `src/components/layout/app-header.test.tsx` *(renamed)* | Existing assertions against `AppHeader`; add brand-link and avatar assertions |
| `src/components/layout/app-shell.tsx` | Import rename; `pt-topbar` on `main` |
| `src/components/layout/app-shell.test.tsx` | `[data-header]`, glass classes, scroll states |
| `src/components/layout/nav-menu.tsx` | `side="bottom"`, doc comment |
| `src/routes/home.tsx` | `-mt-topbar` on the page section |
| `src/features/title/title-hero.tsx`, `title-skeleton.tsx` | `-mt-topbar` on the bleed hero |
| `src/styles/index.css` | `header-enter` keyframe/utility, `menu-enter` origin |
| `src/lib/hooks/use-scrolled.ts` | Comment |
| `src/App.tsx` | Toast `offset`, comment |
| `DESIGN_TOKENS.md` | `--layout-topbar` and `--z-header` rows; remove the "bottom dock capsule" wording |

No new i18n keys: the header uses `strings.app.name`, `strings.nav.*` and `strings.nav.searchPlaceholder`. No new tokens.

## 9. Testing and acceptance

Colocated Vitest:

- `app-header.test.tsx`: active destination marked; palette opens from the search control; compact menu lists every destination; brand link has the app name; avatar link has the Settings name and `aria-current` on `/settings`.
- `app-shell.test.tsx`: `[data-header]` toggles `data-scrolled` and swaps `bg-surface/55` → `bg-surface/88` + `shadow-card` on scroll; settings navigation still works; page scroll restoration unchanged.
- Existing `NavMenu` coverage continues to pass with the menu now below the trigger.
- `pnpm check`.

Manual acceptance in `pnpm dev:web` (1440 px, 1024 px, 390 px, and `ar`):

- Home and a title page show artwork behind the glass at rest; scrolled, the bar is clearly stronger but still glass.
- Every other page's heading clears the bar at rest.
- Active pill slides between destinations; icons align with labels; nothing wraps at 1024 px.
- Compact menu opens downward, above content, below the bar.
- RTL mirrors the row; the wordmark stays LTR.
- Keyboard: tab order is brand → nav → search → account; `⌘K`/`Ctrl+K` opens the palette from the search control.

## 10. Risks

| Risk | Mitigation |
| --- | --- |
| Ink over a bright backdrop loses contrast | 55 % surface + `backdrop-blur-xl` + hairline; verify on the brightest hero slide and the light theme |
| Hero pages double-count the offset | Only the three known full-bleed heroes get `-mt-topbar`; others are untouched |
| Wordmark crowds phones | Hidden below `sm`; mark remains |
| Nav does not fit at 1024 px with icon+label | `px-3.5`, `gap-2`; verify at 1024 px, tighten to `px-3` if needed |
| Settings discoverability drops when the gear becomes an avatar | `aria-label` stays "Settings"; nav order and the compact menu still reach it |
| Rename churn | Mechanical rename; tests updated in the same change |

## 11. Success criteria

- The app has a single top glass bar matching the reference's structure with the CeeMax lockup.
- Heroes run under the bar; every other page starts below it; scrolling never shifts layout.
- Search and account controls behave as before (palette, Settings) with the new visual.
- Light, dark, RTL and reduced motion all hold; `pnpm check` green.
