# Vela Design Tokens

The machine-readable source of truth is [`src/styles/tokens.css`](src/styles/tokens.css).
Tailwind consumes it through the `@theme inline` block in
[`src/styles/index.css`](src/styles/index.css). Components must use generated
utilities (`bg-surface`, `text-muted`, `h-control-lg`, `z-modal`, …) or
`var(--token)`; they must not introduce raw hex values, arbitrary font sizes,
off-scale radii or new z-index numbers.

This file documents the contract. If a value changes, change `tokens.css` and
this table together.

---

## 1. Rules this system encodes

These come from the UI/UX review checklist and are enforced by the token shape.

| Rule                                     | Implementation                                                                                                                      |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Text contrast ≥ 4.5:1 (large text ≥ 3:1) | Every text/surface pair in §2 is verified; light status tones are re-tuned instead of inverted.                                     |
| UI boundaries and icons ≥ 3:1            | `--border-strong` for interactive boundaries; `--text-faint` still passes 4.5:1.                                                    |
| Never ship a label below 12 px           | `caption` (12 px) is the smallest non-overline step; `micro` (11 px) is reserved for uppercase overlines/badges.                    |
| Minimum touch target 44 × 44 px          | `--hit-target: 44px`; primary buttons and inputs are 44 px. Compact toolbar controls may be 32–40 px but keep 8 px between targets. |
| 4-pt spacing rhythm, 8-pt layout rhythm  | `--space-1` … `--space-20`; no arbitrary padding values.                                                                            |
| One type scale                           | `display / h1 / h2 / h3 / body / body-strong / small / caption / micro`.                                                            |
| One radius ladder                        | `xs / sm / md / lg / xl / 2xl / full`.                                                                                              |
| Visible focus                            | 2 px `--accent` ring with 2 px offset on every focusable element.                                                                   |
| Motion conveys meaning, not decoration   | 120/180/260 ms, one standard ease; reduced-motion collapses durations to 0.                                                         |
| One stacking ladder                      | `z-raised` → `z-tooltip`; player chrome has its own local rungs.                                                                    |
| No hover-only interaction                | Hover styles are additive; focus-visible and active states are required.                                                            |
| No raw colour in components              | Every literal lives in `tokens.css`; see the audit commands in §10.                                                                 |
| Text reflows                             | rem-based type, no fixed-height text boxes, `max-w-reading` for prose.                                                              |

Accessibility notes that are not tokens: icon-only buttons need an
`aria-label`, form errors must be linked with `aria-describedby`, and loading
states need a `role="status"` or an `aria-busy` announcement.

---

## 2. Colour

### Palette — the only six colours

The semantic tokens resolve to this ramp; no other hue is allowed. The alpha
variants repeat the same RGB with opacity.

| Name         | Value     |
| ------------ | --------- |
| Seasalt      | `#f8fafa` |
| Silver       | `#c5c9c8` |
| Gray         | `#818283` |
| Davy's gray  | `#4f5052` |
| Raisin black | `#282728` |
| Night        | `#0d0e10` |

### Semantic surfaces and ink

| Token              | Dark                   | Light             | Use                         |
| ------------------ | ---------------------- | ----------------- | --------------------------- |
| `--bg`             | `#0d0e10` Night        | `#f8fafa` Seasalt | Page wallpaper              |
| `--bg-elevated`    | `#282728` Raisin       | `#c5c9c8` Silver  | Popovers, elevated sections |
| `--bg-raised`      | `#282728`              | `#c5c9c8`         | Skeletons, chips            |
| `--bg-hover`       | `#282728`              | `#c5c9c8`         | Hover/selected rows         |
| `--surface`        | `#0d0e10`              | `#f8fafa`         | App frame, dialogs          |
| `--surface-soft`   | `#282728`              | `#c5c9c8`         | Panels, inputs              |
| `--surface-strong` | `#4f5052` Davy         | `#818283` Gray    | Nested panels               |
| `--border`         | Seasalt 8%             | Night 8%          | Default hairlines           |
| `--border-strong`  | Seasalt 16%            | Night 16%         | Hover boundaries, controls  |
| `--text`           | `#f8fafa`              | `#0d0e10`         | Primary ink                 |
| `--text-muted`     | `#c5c9c8`              | `#4f5052`         | Secondary copy              |
| `--text-faint`     | Silver 72%             | Night 70%         | Metadata, placeholders      |
| `--text-inverse`   | `#0d0e10`              | `#f8fafa`         | Ink on `--accent`           |
| `--accent`         | `#f8fafa`              | `#0d0e10`         | Primary action / focus      |
| `--accent-hover`   | 88% Seasalt/12% Silver | `#4f5052`         | Hover                       |
| `--accent-press`   | `#c5c9c8`              | `#0d0e10`         | Press                       |
| `--accent-soft`    | Seasalt 10%            | Night 6%          | Soft selected background    |
| `--overlay`        | Night 62%              | Night 52%         | Modal scrim                 |
| `--frame-border`   | Seasalt 7%             | Night 5%          | Floating app frame          |

### Status tones (status only — never decoration)

| Token       | Dark      | Light     | Notes                                          |
| ----------- | --------- | --------- | ---------------------------------------------- |
| `--success` | `#c5c9c8` | `#4f5052` | Calm ink; passes on its 15% tint.              |
| `--warning` | `#c5c9c8` | `#4f5052` | Calm ink; passes on its 15% tint.              |
| `--danger`  | `#f8fafa` | `#0d0e10` | Brightest ink; passes on its 15% tint.         |
| `--info`    | `#c5c9c8` | `#4f5052` | Calm ink; passes on its 15% tint.              |
| `--star`    | `#c5c9c8` | `#818283` | Graphical rating cue, ≥ 3:1 on page and media. |

Status has no hue: severity is carried by tone, icon and copy. Danger buttons
use a tonal outline instead of a filled accent so they never read as primary.

### Verified contrast

Measured against `--surface` unless stated. Dark ratios use Night (`#0d0e10`);
light ratios use Seasalt (`#f8fafa`) and the raised Silver step in parentheses.
Dark text on Raisin (`#282728`) measures 14.21:1, muted 8.90:1, faint 5.37:1;
light text on Silver measures 11.55:1, muted 4.83:1, faint 5.68:1.

| Pair                           | Dark    | Light           |
| ------------------------------ | ------- | --------------- |
| `--text`                       | 18.43:1 | 18.43:1 (11.55) |
| `--text-muted`                 | 11.55:1 | 7.70:1 (4.83)   |
| `--text-faint`                 | 6.37:1  | 7.13:1 (5.68)   |
| `--text-inverse` on `--accent` | 18.43:1 | 18.43:1         |
| `--success`                    | 11.55:1 | 7.70:1 (4.83)   |
| `--warning`                    | 11.55:1 | 7.70:1 (4.83)   |
| `--danger`                     | 18.43:1 | 18.43:1 (11.55) |
| `--info`                       | 11.55:1 | 7.70:1 (4.83)   |

### Media colour — locked to dark

Artwork, subtitles, the native player and anything drawn over video must stay
legible on arbitrary frames. These tokens do **not** change with the light
theme.

| Token                      | Value                   | Use                    |
| -------------------------- | ----------------------- | ---------------------- |
| `--media-surface`          | `#0d0e10`               | Player shell           |
| `--media-surface-raised`   | `#282728`               | Player popovers/cards  |
| `--media-surface-deep`     | `#0d0e10`               | Full-screen backdrop   |
| `--media-surface-art`      | `#282728`               | Artwork fallback       |
| `--media-ink`              | `#f8fafa`               | Primary ink on media   |
| `--media-ink-muted`        | Seasalt 72%             | Secondary              |
| `--media-ink-faint`        | Seasalt 55%             | Metadata               |
| `--media-border`           | Seasalt 14%             | Default media hairline |
| `--media-border-strong`    | Seasalt 30%             | Emphasis               |
| `--media-scrim`            | Night 62%               | Badge/chip backing     |
| `--media-scrim-strong`     | Night 80%               | Dialog scrim           |
| `--media-scrim-heavy`      | Night 85%               | Hero scrim             |
| `--media-scrim-soft`       | Night 20%               | Hero gradient mid-stop |
| `--media-scrim-faint`      | Night 10%               | Hero gradient end      |
| `--media-track`            | Seasalt 22%             | Slider rail            |
| `--media-shadow`           | `0 24px 60px` Night 50% | Floating media cards   |
| `--media-play-shadow`      | `0 18px 50px` Night 40% | Hero play button       |
| `--media-hero-text-shadow` | drop shadow             | Hero copy over artwork |
| `--media-text-shadow`      | layered Night shadow    | Subtitles              |
| `--media-scrim-top/bottom` | Night gradients         | Player/hero scrims     |

The only non-media gradient is `--avatar-gradient` (Davy's gray → Raisin
black).

---

## 3. Typography

Font: Inter Variable (`--font-sans`), JetBrains Mono (`--font-mono`).

| Utility                             | Size / line                       | Weight | Tracking          | Use                         |
| ----------------------------------- | --------------------------------- | ------ | ----------------- | --------------------------- |
| `display`                           | 56 / 60 px                        | 700    | -0.03em           | Marketing/empty hero        |
| `h1`                                | 40 / 44 px                        | 700    | -0.02em           | Page title (composite)      |
| `text-page-title` + `font-semibold` | `clamp(30px, 4vw, 44px)` / 1.05   | 600    | -0.035em          | App page header             |
| `text-hero` + `font-semibold`       | `clamp(34px, 4.8vw, 60px)` / 1.02 | 600    | -0.045em          | Campaign/hero title         |
| `h2`                                | 28 / 34 px                        | 650    | -0.01em           | Section heading             |
| `h3`                                | 20 / 26 px                        | 600    | 0                 | Card/panel heading          |
| `body`                              | 15 / 24 px                        | 400    | 0                 | Default copy                |
| `body-strong`                       | 15 / 24 px                        | 550    | 0                 | Emphasised copy             |
| `small`                             | 13 / 18 px                        | 400    | 0                 | Dense UI copy               |
| `caption`                           | 12 / 16 px                        | 400    | 0                 | Smallest non-overline label |
| `micro`                             | 11 / 14 px                        | 500    | 0.04em, uppercase | Overline/badge only         |

Rules:

- Use the composite utilities (`h1`, `body`, `small`, `micro`) when the whole
  style is wanted. Use the size-only utilities (`text-h3`, `text-body`,
  `text-small`, `text-caption`, `text-micro`) when a component needs to keep
  its own weight or casing.
- `micro` is uppercase by design. For normal-case 11–12 px labels use
  `text-caption`.
- Never write `text-[13px]`, `leading-[17px]` or `tracking-[-0.035em]` in a
  feature component. Add a step here first if the scale is genuinely missing
  one.
- Weights 550 and 650 are intentional optical steps for Inter Variable; do not
  replace them with 500/700.

---

## 4. Space, radius and shape

Spacing: `4, 8, 12, 16, 20, 24, 28, 32, 36, 40, 48, 56, 64, 80` px
(`--space-1` … `--space-20`).

| Radius | Value  | Use                           |
| ------ | ------ | ----------------------------- |
| `xs`   | 4 px   | Tiny chips, code              |
| `sm`   | 8 px   | Inputs inside compact menus   |
| `md`   | 12 px  | Menu rows, small cards        |
| `lg`   | 18 px  | Standard panels, poster cards |
| `xl`   | 26 px  | Dialogs, app panels           |
| `2xl`  | 34 px  | Hero surfaces, app frame      |
| `full` | 999 px | Pills, avatars, icon buttons  |

Radii are intentionally soft. Do not introduce 14/20/22/24/28/30 px variants;
pick the nearest step.

---

## 5. Controls, icons and layout

| Token          | Value | Use                                        |
| -------------- | ----- | ------------------------------------------ |
| `--control-xs` | 28 px | Dense badges/toggles                       |
| `--control-sm` | 32 px | Compact icon buttons, small nav pills      |
| `--control-md` | 40 px | Toolbar/search/small buttons               |
| `--control-lg` | 44 px | Default button, input, primary target      |
| `--control-xl` | 48 px | Large CTA                                  |
| `--hit-target` | 44 px | Minimum pointer target for primary actions |

The `range-vela` utility themes the native range control (rail, thumb,
hover, progress and focus ring) from `--surface-strong`, `--text`/`--accent`
and `--radius-full`; use it on `input[type=range]` instead of an
`appearance-none` reset. `range-media` is the same control on the player's
fixed-dark media layer, drawing from `--media-track` and `--media-ink`.

Icon sizes: 12 / 14 / 16 / 18 / 20 / 24 px (`--icon-xs` … `--icon-2xl`).
Use `size-icon-md` when the icon is part of a layout; pass the number to lucide
when it is a fixed decoration.

Layout containers feed `max-w-*` utilities:

| Token                    | Value           | Utility                                                 |
| ------------------------ | --------------- | ------------------------------------------------------- |
| `--layout-content`       | none            | `max-w-content` (full width)                            |
| `--layout-dev`           | 1600 px         | `max-w-dev`                                             |
| `--layout-settings`      | 1240 px         | `max-w-settings`                                        |
| `--layout-reading`       | 65ch            | `max-w-reading`                                         |
| `--layout-reading-tight` | 52ch            | `max-w-reading-tight`                                   |
| `--layout-reading-wide`  | 82ch            | `max-w-reading-wide`                                    |
| `--layout-dialog`        | 640 px          | `max-w-dialog`                                          |
| `--layout-dialog-sm`     | 480 px          | `max-w-dialog-sm`                                       |
| `--layout-sheet`         | 420 px          | `max-w-sheet`                                           |
| `--layout-onboarding`    | 560 px          | `max-w-onboarding`                                      |
| `--layout-tooltip`       | 280 px          | `max-w-tooltip`                                         |
| `--layout-topbar`        | 64 px           | `h-topbar`; content clears it, heroes run under it      |
| `--page-gutter`          | 20 → 24 → 32 px | `px-page`; 24 px from `sm` (640), 32 px from `md` (768) |

Player panel: `--layout-player-panel: 420px`; poster widths: 148/164/180/220 px.

`bleed-page` is the one layout utility with no token of its own: it applies
`margin-inline: calc(var(--page-gutter) * -1)` so a full-bleed media band can
reach the viewport edge while its own content keeps the page inset. Page
content, page headers and the top bar all share the gutter; only media bands
cancel it.

---

## 6. Elevation and motion

| Token            | Value                   | Use                |
| ---------------- | ----------------------- | ------------------ |
| `--shadow-card`  | `0 10px 28px` black 35% | Poster cards       |
| `--shadow-pop`   | `0 24px 70px` black 62% | Dialogs, menus     |
| `--shadow-glow`  | 1 px ring + 30 px glow  | Focused media      |
| `--shadow-frame` | `0 40px 120px`          | Floating app frame |

| Token           | Value                               |
| --------------- | ----------------------------------- |
| `--dur-fast`    | 120 ms                              |
| `--dur-base`    | 180 ms                              |
| `--dur-slow`    | 260 ms                              |
| `--dur-slower`  | 400 ms                              |
| `--ease-out`    | `cubic-bezier(0.2, 0.8, 0.2, 1)`    |
| `--ease-in`     | `cubic-bezier(0.4, 0, 1, 1)`        |
| `--ease-in-out` | `cubic-bezier(0.4, 0, 0.2, 1)`      |
| `--ease-spring` | `cubic-bezier(0.34, 1.56, 0.64, 1)` |

Exit animations should be at or below the enter duration. Reduced motion
(`prefers-reduced-motion` or `html[data-reduce-motion='true']`) sets every
duration to 0 and every easing to `linear`; opacity-only transitions are the
fallback.

Player icons follow the same contract: a press scales the glyph to `0.88`
(directional glyphs nudge 2 px, rotate/settings glyphs turn 30–45°) over
`--dur-base` with `--ease-spring`; two-meaning glyphs crossfade with a small
rotate/scale; selected ticks pop in once at `--dur-slow`. The shared components
live in `src/features/title/player-motion.tsx`. Reduced motion collapses all of
it through the duration tokens above.

---

## 7. Stacking order

| Token         | z-index | Use                      |
| ------------- | ------- | ------------------------ |
| `--z-raised`  | 10      | Badges over artwork      |
| `--z-sticky`  | 20      | In-flow sticky elements  |
| `--z-header`  | 30      | App header bar           |
| `--z-overlay` | 40      | Scrims                   |
| `--z-modal`   | 50      | Dialogs, command palette |
| `--z-player`  | 60      | Full-screen player       |
| `--z-toast`   | 70      | Toasts, skip link        |
| `--z-tooltip` | 80      | Tooltips                 |

Player-local rungs: `--z-player-chrome` 20, `--z-player-controls` 30,
`--z-player-overlay` 40. Never invent a new number in a component.

---

## 8. Using tokens

```tsx
// Preferred: docked sections are open, not cards
<section className="border-b border-border pb-6">
  <h2 className="h2 text-text">Continue watching</h2>
  <p className="small text-muted">3 episodes left</p>
  <button className="h-control-lg rounded-full bg-accent px-5 text-body font-semibold text-inverse">
    Resume
  </button>
</section>

// Media surfaces stay dark in both themes
<aside className="bg-media text-media-ink border-media-border">
  <p className="text-caption text-media-ink-faint">S1 · E4</p>
</aside>

// Direct variable when a utility cannot express it
style={{ boxShadow: 'var(--shadow-pop)' }}
```

Do **not**:

```tsx
<div className="bg-[#101014] text-[13px] rounded-[22px] z-[60]" />
```

If Tailwind does not generate the utility you need, add the token to
`@theme inline` in `index.css` first.

---

## 9. Adding or changing a token

1. Add the value to the right layer in `tokens.css` (semantic colour, type,
   space, control, layout, motion, z-index).
2. If it needs a utility, map it from `@theme inline` in `index.css`:
   `--color-*`, `--text-*`, `--spacing-*`, `--container-*`, `--radius-*`,
   `--shadow-*`, `--duration-*`, `--ease-*`.
3. Show it on `#/dev/ui` so both themes and reduced motion can be checked.
4. Replace ad-hoc values in components with the new token.
5. Update this document if the public contract changed.
6. Run `pnpm build` (Tailwind compiles the new utilities) and `pnpm check`
   (typecheck, lint, tests).

Never duplicate a literal in a component “for now”. A one-off value is a
missing token or an intentional exception that belongs in this file.

---

## 10. Audit and migration status

Search for drift before a UI PR:

```bash
# raw colours outside the token file
# (use your editor's regex search; ripgrep is not installed on this machine)
#[0-9a-fA-F]{3,8}\b

# arbitrary type sizes
text-\[[0-9]+px\]

# arbitrary radii / z-index
rounded-\[
z-\[|z-(10|20|30|40|50|60)\b
```

Migrated to tokens: core primitives (`Button`, `IconButton`, `Badge`, `Input`,
`Field`, `Tabs`, `Dialog`, `Tooltip`), app header, command palette, app shell,
onboarding, route error, media cards, title hero, player panel/dialog, native
player chrome, subtitle shadows, and skeleton/container widths.

The audit above is clean in `src/`: no arbitrary type sizes, off-scale radii,
raw z-index values, raw hex/rgb colours or `white`/`black` colour utilities
remain in feature components. The remaining `var(--token)` utility pairs are
token-backed (for example `text-[var(--text-muted)]`). The one exception is
`SUBTITLE_DEFAULT_COLOR` in `src/lib/subtitles/appearance.ts` — that is user
data (the initial subtitle colour, now Seasalt), not a design token.

Light theme is a first-class theme, not a filter: verify every changed surface
in both themes and check status text against its tinted background.
