# Home hero split, transparent header and phone navigation

**Date:** 2026-12-09
**Status:** Approved 2026-12-09; implemented 2026-12-10 on `feature/home-hero-split`
**Scope:** Home page top band and the app header. No route, data, playback or settings behaviour changes.

## 1. Intent

Three owner requests:

1. Split the home hero: the main hero on the left, **Continue watching** on the right,
   matching the supplied reference.
2. Remove the background from the top navigation bar. The owner chose the
   **full-width bar strip**: the header itself stays transparent, while the rounded
   containers around the nav links and search remain.
3. Use the same navigation bar on phones: logo at the top left, profile at the top
   right, and the main "C" mark only instead of the full lockup.

## 2. Goals

- From `lg` up, the home top band is two columns: hero ≈ 2/3, Continue watching
  ≈ 1/3 with compact thumb + title rows.
- The header is transparent at every scroll position: no fill, border, shadow or
  backdrop blur.
- Every primary destination is visible in the header on phones as an icon-only
  pill between the C mark and the account avatar. The wordmark only appears from
  `lg`.
- Keep the existing hero controls and carousel behaviour. This change is layout,
  not a new hero interaction model.

## 3. Non-goals

- Replacing the hero's Play / Add to list / Trailer buttons with the reference's
  single round Play control.
- Changing Continue watching data, resume targets, removal behaviour or the
  library's own up-next surface.
- A new bottom navigation, profile switcher or search route.
- Re-theming, new colour literals or new tokens.

## 4. Approaches

**A. Responsive split at `lg` with the existing rail below it (chosen).** One
media-query switch in `HomePage`. Desktop gets a two-column band and a compact
vertical list; phones keep today's hero and horizontal continue rail. No
duplicate DOM, no empty column.

**B. CSS-only split with both variants in the DOM.** Avoids the media query but
duplicates headings and links for assistive tech and makes every test query
ambiguous. Rejected.

**C. Always split, with an empty-state Continue watching panel.** Keeps the grid
stable on first run but wastes a third of the home page before the user has any
history. Rejected; the hero takes the full width when there is nothing to resume.

## 5. Design

### 5.1 Home band

- `HomePage` uses `useMediaQuery('(min-width: 1024px)')`.
- `split = isLarge && (continueNow.entries.length > 0 || continueNow.isLoading)`.
- When split: a grid `lg:grid-cols-[minmax(0,2fr)_minmax(320px,1fr)]` with
  `gap-4`. The hero cell has `lg:min-h-[clamp(380px,32vw,640px)]`, fills the
  row, clips to `rounded-lg`, and no longer bleeds past the page gutter. The
  band height follows the hero's width (≈2:1), so the panel stretches to match
  instead of defining a short banner from its three rows. A min-height is used
  rather than `aspect-ratio` so a very long title can still grow the card.
- When not split: the hero keeps today's `HERO_HEIGHT` and `bleed-page` classes.
- Below the band, the existing `pt-8` content block is unchanged. The mobile
  Continue rail renders only when not large; the desktop panel replaces it.
- If Continue watching is empty on desktop, the hero goes full width.

### 5.2 Continue panel

- Same `continueNow.entries` data as the rail; the first three entries on
  `lg`/`xl` and a fourth at `2xl`. Thumbnails grow `112 → 144 → 176 px` with
  the panel, and titles step up to `text-body` from `xl`.
- Header row: `h2` with `strings.home.continueWatching` and a "See all" link to
  `/library?tab=continue`.
- Each row is a new `ContinueRow` in `continue-card.tsx`: 112 px landscape
  thumbnail, title, year/type/season/episode meta, watched count when present,
  progress bar or "Up next", and the existing remove action on hover/focus.
- Rows keep the existing resume links and `onRemove(rows)` handlers.
- The panel is padded by `pt-topbar` so its heading clears the transparent header.
- Loading shows three row skeletons; empty removes the panel and expands the hero.

### 5.3 Header

- Remove `useScrolled` and every state-dependent surface class. The bar is
  `pointer-events-none absolute inset-x-0 top-0 z-header`; the inner row keeps
  `header-enter` and `pointer-events-auto`.
- The nav link/search pills and the avatar keep their existing surfaces.
- `data-header` stays for the shell test.

### 5.4 Phone navigation

- Grid becomes `grid-cols-[auto_minmax(0,1fr)_auto]` below `md` and returns to the
  current centred layout from `md`.
- Brand: C mark only below `lg`; wordmark from `lg`.
- The centre nav is always present. Items are icon-only 32 px targets below `md`
  and icon + label from `md`; each link gets `aria-label` so its name survives the
  hidden label. The pill can scroll horizontally (`no-scrollbar`) if a 320 px
  screen cannot fit it.
- Keep the search icon and account avatar on the right; remove the hamburger and
  `NavMenu`, now redundant.
- No second bar and no change to the 64 px height or safe-area padding.

## 6. Files touched

| File | Change |
| --- | --- |
| `src/lib/hooks/use-media-query.ts` | New shared `useMediaQuery`; `use-small-player.ts` imports it |
| `src/routes/home.tsx` | Split band, panel, media-query switch, skeleton |
| `src/components/media/hero-carousel.tsx` | Accept `className`; root fills its cell |
| `src/features/library/continue-card.tsx` | New compact `ContinueRow` |
| `src/components/layout/app-header.tsx` | Transparent bar, phone nav, no hamburger |
| `src/components/layout/nav-menu.tsx` | Delete (unused) |
| `src/components/layout/app-header.test.tsx` | Destinations visible in the bar; menu tests removed |
| `src/components/layout/app-shell.test.tsx` | Header stays transparent while scrolling |
| `src/routes/home.test.tsx` | Desktop split and empty-history fallback |

## 7. Testing and acceptance

- `pnpm check` green.
- Home at 1440 px with progress: hero and three compact Continue rows side by
  side; hero copy and controls stay legible; "See all" reaches the continue tab.
- Home at 1920 px with progress: hero and panel are roughly 2:1 wide, the hero
  is roughly 2:1 itself, the panel shows four rows, and the carousel controls
  sit at the hero's top-left.
- Home with no progress: hero takes the full width; no empty panel.
- 390 px: C mark, icon-only nav pill, search and avatar fit without horizontal
  page scroll; every destination is reachable and marked when active.
- Scrolling any page never adds a background to the header.
- RTL mirrors the band and the header row; the C mark and wordmark stay LTR.

## 8. Risks

| Risk | Mitigation |
| --- | --- |
| 64 px bar over bare artwork loses logo contrast | Artwork is dark and the media scrims stay; verify on the brightest hero slide |
| Five icons plus search crowd a 360 px phone | 32 px items, pill scrolls if needed; verify 360 and 390 |
| Removing the hamburger hides no destination | All five are direct links; app-header test asserts every label |
| Hero becomes too short for long titles | `min-h-[380px]`; title wraps inside the existing 72% max width |
| Compact rows duplicate the library surface | Rows reuse resume/remove logic and only appear on home desktop |

## 9. Cinematic revision (2026-12-10)

The first implementation capped the panel at 460 px. At 1920 px that made the
hero 1400 × 390 (3.6:1) — a letterbox strip next to a three-row sidebar. The
owner chose the cinematic direction:

- The split is a true 2:1 column ratio; the hero's height comes from a
  `clamp(380px, 32vw, 640px)` floor (≈2:1), not from the panel's row count,
  and can still grow for a very long title.
- The panel fills that height: three rows through `xl`, a fourth at `2xl`;
  thumbnails grow 112 → 144 → 176 px and titles step up at `xl`.
- In split mode the carousel dots and pause move to the hero's top-left, below
  the header, so the bottom band is only the title, meta and action row.
