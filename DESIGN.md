---
name: Vela
description: Local-first media hub — a darkened room where the artwork leads and every panel states its condition.
colors:
  bg: '#0e0e0e'
  surface: '#0e0e0e'
  surface-soft: '#262626'
  surface-strong: '#404040'
  bg-raised: '#262626'
  bg-hover: '#262626'
  text: '#fafafa'
  muted: '#a1a1a1'
  faint: '#909090'
  inverse: '#171717'
  accent: '#e5e5e5'
  accent-hover: '#d4d4d4'
  accent-press: '#fafafa'
  accent-soft: '#404040'
  border: '#262626'
  border-strong: '#404040'
  overlay: 'rgb(10 10 10 / 0.62)'
  success: '#d4d4d4'
  warning: '#d4d4d4'
  danger: '#ff7a7d'
  info: '#d4d4d4'
  star: '#d4d4d4'
typography:
  display:
    fontFamily: "'Inter Variable', Inter, system-ui, -apple-system, 'Segoe UI', sans-serif"
    fontSize: '3.5rem'
    lineHeight: '3.75rem'
    fontWeight: 700
    letterSpacing: '-0.03em'
  h1:
    fontFamily: "'Inter Variable', Inter, system-ui, -apple-system, 'Segoe UI', sans-serif"
    fontSize: '2.5rem'
    lineHeight: '2.75rem'
    fontWeight: 700
    letterSpacing: '-0.02em'
  page-title:
    fontFamily: "'Inter Variable', Inter, system-ui, -apple-system, 'Segoe UI', sans-serif"
    fontSize: 'clamp(1.875rem, 4vw, 2.75rem)'
    lineHeight: 1.05
    fontWeight: 600
    letterSpacing: '-0.035em'
  hero:
    fontFamily: "'Inter Variable', Inter, system-ui, -apple-system, 'Segoe UI', sans-serif"
    fontSize: 'clamp(2.125rem, 4.8vw, 3.75rem)'
    lineHeight: 1.02
    fontWeight: 600
    letterSpacing: '-0.045em'
  h2:
    fontFamily: "'Inter Variable', Inter, system-ui, -apple-system, 'Segoe UI', sans-serif"
    fontSize: '1.75rem'
    lineHeight: '2.125rem'
    fontWeight: 650
    letterSpacing: '-0.01em'
  h3:
    fontFamily: "'Inter Variable', Inter, system-ui, -apple-system, 'Segoe UI', sans-serif"
    fontSize: '1.25rem'
    lineHeight: '1.625rem'
    fontWeight: 600
  body:
    fontFamily: "'Inter Variable', Inter, system-ui, -apple-system, 'Segoe UI', sans-serif"
    fontSize: '0.9375rem'
    lineHeight: '1.5rem'
    fontWeight: 400
  body-strong:
    fontFamily: "'Inter Variable', Inter, system-ui, -apple-system, 'Segoe UI', sans-serif"
    fontSize: '0.9375rem'
    lineHeight: '1.5rem'
    fontWeight: 550
  small:
    fontFamily: "'Inter Variable', Inter, system-ui, -apple-system, 'Segoe UI', sans-serif"
    fontSize: '0.8125rem'
    lineHeight: '1.125rem'
    fontWeight: 400
  caption:
    fontFamily: "'Inter Variable', Inter, system-ui, -apple-system, 'Segoe UI', sans-serif"
    fontSize: '0.75rem'
    lineHeight: '1rem'
    fontWeight: 400
  micro:
    fontFamily: "'Inter Variable', Inter, system-ui, -apple-system, 'Segoe UI', sans-serif"
    fontSize: '0.6875rem'
    lineHeight: '0.875rem'
    fontWeight: 500
    letterSpacing: '0.04em'
rounded:
  xs: '4px'
  sm: '8px'
  md: '12px'
  lg: '18px'
  xl: '26px'
  2xl: '34px'
  full: '999px'
spacing:
  space-1: '4px'
  space-2: '8px'
  space-3: '12px'
  space-4: '16px'
  space-5: '20px'
  space-6: '24px'
  space-8: '32px'
  space-12: '48px'
components:
  button-primary:
    backgroundColor: '{colors.accent}'
    textColor: '{colors.inverse}'
    typography: '{typography.body}'
    rounded: '{rounded.full}'
    height: '44px'
    padding: '0 20px'
  button-primary-hover:
    backgroundColor: '{colors.accent-hover}'
  button-primary-active:
    backgroundColor: '{colors.accent-press}'
  button-secondary:
    backgroundColor: '{colors.surface-soft}'
    textColor: '{colors.text}'
    typography: '{typography.body}'
    rounded: '{rounded.full}'
    height: '44px'
    padding: '0 20px'
  button-secondary-sm:
    backgroundColor: '{colors.surface-soft}'
    textColor: '{colors.text}'
    typography: '{typography.small}'
    rounded: '{rounded.full}'
    height: '40px'
    padding: '0 16px'
  button-danger:
    backgroundColor: '{colors.danger}'
    textColor: '{colors.inverse}'
    typography: '{typography.body}'
    rounded: '{rounded.full}'
    height: '44px'
    padding: '0 20px'
  input:
    backgroundColor: '{colors.surface-soft}'
    textColor: '{colors.text}'
    typography: '{typography.body}'
    rounded: '{rounded.xl}'
    height: '44px'
    padding: '0 16px'
  select-pill:
    backgroundColor: '{colors.surface}'
    textColor: '{colors.text}'
    typography: '{typography.small}'
    rounded: '{rounded.full}'
    height: '40px'
    padding: '0 36px 0 16px'
  settings-card:
    backgroundColor: '{colors.surface-soft}'
    textColor: '{colors.text}'
    rounded: '{rounded.lg}'
    padding: '24px 24px 8px'
  chip-state:
    backgroundColor: '{colors.bg-raised}'
    textColor: '{colors.muted}'
    typography: '{typography.caption}'
    rounded: '{rounded.full}'
    padding: '2px 8px'
  badge-success:
    backgroundColor: 'rgb(110 231 183 / 0.15)'
    textColor: '{colors.success}'
    typography: '{typography.micro}'
    rounded: '{rounded.full}'
    padding: '4px 10px'
  switch-track:
    backgroundColor: '{colors.bg-hover}'
    rounded: '{rounded.full}'
    height: '24px'
    width: '44px'
  switch-track-checked:
    backgroundColor: '{colors.accent}'
  switch-thumb:
    backgroundColor: '{colors.text}'
    rounded: '{rounded.full}'
    size: '20px'
  segmented-active:
    backgroundColor: '{colors.text}'
    textColor: '{colors.inverse}'
    typography: '{typography.small}'
    rounded: '{rounded.full}'
    padding: '8px 16px'
---

# Design System: Vela

## Overview

**Creative North Star: "The Darkened Room"**

Vela is built like a room with the lights down: a graphite ground (the page at `--bg`, the app frame at `--surface`) that recedes so posters, artwork and video are the brightest things on screen. Depth is tonal, not literal — but docked content sits **directly on the page**. Hierarchy is carried by type, space and a single hairline; a surface appears only for a media artifact (poster, still, logo) or a layer that genuinely floats (dialog, menu, player chrome). The accent is ink, not color: the primary action is a light-on-dark pill (`--accent` with `--text-inverse`), one step below headline ink, so only the destructive red is allowed to carry urgency.

Density is calm and legible. One Inter ramp carries everything from the fluid page title down to 12px captions; rows breathe on a 16px rhythm against the page gutter; controls are generous pills (44px for primary actions). Large media bands (home hero, title hero, continue feature) run full-bleed and stay locked to the dark media layer, so the room around them can be light without dimming the picture. Colour comes from the Graphite Mono neutral ramp — deep, card, page, raised, accent, ring, muted, primary and ink — and status is reported with tone, icon and copy; the theme's destructive red is the one hue, reserved for danger and failure. Both themes are first-class (dark is the default; `html[data-theme='light']` swaps every semantic token), and the media layer stays locked to dark in both so anything drawn over video remains legible.

**Key Characteristics:**

- Graphite open ground; hairline rules and whitespace instead of docked cards
- One floating navigation dock — the only page-level surface in the chrome
- Full-bleed cinematic media bands that fade into the page or end on a clean edge
- Monochrome ink accent — light-on-dark pills for primary actions
- Status tones are meaning, never decoration
- Every settings section states what it controls before its rows
- Soft, pill-forward controls; one radius ladder, nothing in between
- 12px label floor, rem-based type, visible focus, reduced-motion parity

## Colors

One graphite neutral ramp — deep, card, page, raised, accent, ring, muted, primary and ink — carries every surface and ink. The only hue is the theme's destructive red; hierarchy is luminance, and status is distinguished by tone, icon and copy. Dark values below are the shipped default theme; the light theme swaps each semantic token (documented in `DESIGN_TOKENS.md` §2), and the media layer never swaps.

### Primary

- **Graphite primary** (`accent`, `#e5e5e5`): the primary action fill and focus ring — a light-on-dark ink one step below primary text, so accent reads as the loudest control, not a brand color. `accent-hover` is secondary `#d4d4d4`, `accent-press` is ink `#fafafa`, and `accent-soft` is accent `#404040`, the selection step.

### Neutral

- **Graphite card** (`bg`, `surface`): the main ground — page wallpaper, app frame, dialogs and floating layers. It sits one step darker than the theme's `#171717` background by request.
- **Graphite raised** (`surface-soft`, `bg-raised`, `bg-hover`, `bg-elevated`): inputs, secondary buttons, chips, selected rows and the raised control step.
- **Graphite accent** (`surface-strong`): nested rails and the control step above the raised surface.
- **Graphite ink** (`text`) / **muted** (`muted`) / **faint** (`faint`): the three ink steps — primary copy, secondary copy, metadata. All verified ≥ 4.5:1 on the page and raised surfaces.
- **Graphite page** (`inverse`): ink used only on top of the accent fill.
- **Graphite raised** (`border`) and **accent** (`border-strong`): every visible boundary in the app is one of these two.
- **Overlay** (deep 62%): modal scrim, with a light backdrop blur on dialogs.

### Status tones (status only — never decoration)

- **Graphite secondary** (`success`, `warning`, `info`): saved, connected, working — calm status ink on the dark page.
- **Danger red** (`danger`, `#ff7a7d`; `#b00005` in light): the theme's destructive hue is reserved for destructive and failed states, tuned to stay ≥ 4.5:1 on its 15% tint.
- **Graphite secondary** (`star`): graphical rating cue only (≥ 3:1), never body text. Light theme uses graphite ring so the cue survives both the page and the fixed-dark media layer.
- Severity is carried by tone, icon and copy; the palette spends its one hue on danger, so status never becomes decoration.

Media tokens (`--media-*`: graphite card/page/deep shells, ink at fixed alphas, deep scrims, shadows) are theme-invariant and apply to anything over artwork or video, including the settings avatar discs' `--media-ink`.

### Named Rules

**The Artwork Leads Rule.** The accent is ink, not chroma. No hue outside the graphite ramp and the destructive red may appear on screen; status is reported with tone, icon and copy, and the moment color decorates, it stops signaling.
**The No-Docked-Card Rule.** A section that lives in the page flow is not a card. No rounded panel, no filled surface, no nesting: heading, hairline, rows. Cards are reserved for media artifacts and floating layers, which is why removing them does not make the interface look unfinished.
**The No-Orphan-Value Rule.** Every literal lives in `src/styles/tokens.css`. A one-off value in a component is a missing token or a documented exception; `src/` currently audits clean of raw hex, arbitrary sizes/radii and invented z-indexes.

## Typography

**Display/Body Font:** Inter Variable (fallbacks: Inter, system-ui, -apple-system, Segoe UI)
**Label/Mono Font:** JetBrains Mono (fallback: ui-monospace) — numeric readouts, file paths, hex codes

**Character:** a single grotesque doing all the work; hierarchy comes from size, tight negative tracking on large text, and the intentional intermediate weights. Mono is the machine-voice counterpoint, never used for prose.

### Hierarchy

- **Display** (700, 56/60px, -0.03em): marketing/empty-state heroes only.
- **H1 / Page title** (page headers use the fluid `text-page-title` + 600, clamp 30→44px / 1.05, -0.035em; static `h1` is 700, 40/44px): one per screen.
- **Hero** (600, clamp 34→60px / 1.02, -0.045em): campaign titles over artwork.
- **H2** (650, 28/34px): section headings — the weight steps up because the tracking steps down.
- **H3** (600, 20/26px): card and panel titles; the settings card voice.
- **Body / Body-strong** (400 / 550, 15/24px): default copy; row labels are body-strong on `text`.
- **Small** (400, 13/18px): dense copy — state lines, select text, compact buttons.
- **Caption** (400, 12/16px): hints, chips, metadata — the smallest non-overline label.
- **Micro** (500, 11/14px, +0.04em, uppercase): group labels and badges only (the Badge is micro by construction).

### Named Rules

**The Label Floor Rule.** Nothing user-facing ships below 12px; 11px exists only as uppercase micro. Prose lines cap around the reading measure (`max-w-reading`, 65ch).
**The Optical Weight Rule.** 550 and 650 are intentional Inter Variable steps; never round them to 500/700.
**The No-Ad-Hoc-Step Rule.** Never write `text-[13px]`, `leading-[17px]` or `tracking-[-0.035em]`; if the scale is missing a step, add it to `tokens.css` first.

## Layout

One centered container per screen; the settings surface defines its own width token. Below `md` (768px) everything is a single flowing column; the reading order never changes between breakpoints — column order is set with CSS `order`, not the DOM.

- **Navigation dock:** from `md` up, the top bar is a floating capsule, not a full-width rail — 56px tall, centered with a 12–16px top inset, a soft surface and one active segment. Below `md`, the same destinations dock as a bottom tab bar (icon plus caption label, 56px targets) inside the shell above the bottom safe area; the top bar keeps only brand, search and profile. The main column starts 80px from the top so headings clear the capsule, while heroes may pass behind it.
- **Settings shell:** `max-w-settings` (new token `--layout-settings`, 1240px) centered in the page gutter; a two-column grid at `lg+` with a 48px column gap. The section list is a plain text rail; the active section is heavier ink with a hairline underline, not a filled pill.
- **Page gutter:** `px-page` follows 20px → 24px (640px) → 32px (768px); page content, page headers and the top bar all use it, and only `bleed-page` media bands cancel it.
- **Section anatomy (docked):** a heading plus description, one hairline, then micro group labels over open rows divided by hairlines. Rows use 16–20px vertical padding and no horizontal inset; no enclosing panel and no nested surface.
- **Row anatomy:** label-left / control-right with a 24px+ gap; the label side is capped at the reading measure so long hints wrap, controls never shrink.
- **Media bands:** the home hero, title hero and continue feature are `bleed-page` (full viewport width, content still on the page gutter). They keep the fixed dark media layer in both themes. The home hero is content-sized at 20% above the first-rail reserve: `clamp(432px, calc(120svh - 432px), 984px)` (360px below 420px viewport height). Continue is the first rail under the hero — where the personal rail used to start — four across from `lg`, six from `xl`, seven from `2xl`; more entries page horizontally.
- **Other containers as actually used:** app content `max-w-content` (1800px), dialogs 640px, sheets/player panel 420px, tooltips 280px, dock capsule 56px tall with an 80px main offset; poster widths 148/164/180/220px.

## Elevation & Depth

Flat at rest. Docked content has no surface and no shadow; when a surface is needed (controls, media, floating layers) depth is stated by one tonal step (`bg` → `surface` → `surface-soft` → `surface-strong`/`bg-raised`) plus a 1px hairline. Shadow is reserved for things that genuinely float above the app.

### Shadow Vocabulary

- **Control lift** (`--shadow-card`, `0 10px 28px` black 35%): a play control over artwork, the switch thumb, back-to-top; never a docked poster.
- **Popover throw** (`--shadow-pop`, `0 24px 70px` black 62%): dialogs, menus.
- **Focus glow** (`--shadow-glow`, 1px ring + 30px bloom): focused media surfaces only.
- **Frame float** (`--frame-shadow`, `0 40px 120px` black 70%): the desktop app frame over its wallpaper.
- Light theme ships its own softer blue-tinted values for card/pop/glow; media shadows are fixed-dark.

### Named Rules

**The Flat-At-Rest Rule.** If a surface is docked, it has a hairline, not a shadow — and since docked sections have no surface at all, a shadow means "this can leave."

## Shapes

Gently curved, pill-forward. Radii come from one ladder — 4 / 8 / 12 / 18 / 26 / 34 / 999px — and the silhouette splits by purpose: media artifacts and their controls sit at 12px, dialogs and text inputs at 26px, and every tappable control is a full pill (buttons, selects, switches, chips, badges, segmented tabs). Docked sections have no container radius at all. Corners never mix: do not introduce 14/20/22/24/28/30px one-offs; pick the nearest ladder step.

Borders are 1px hairlines at `border` (rest) and `border-strong` (hover, interactive boundaries — the ≥3:1 affordance). The only gradients in the non-media UI are the avatar fallback (`--avatar-gradient`) and the skeleton shimmer; scrims and hero gradients belong to the media layer alone.

## Components

### Buttons

Pill, semibold, 2px inner icon gap; press is a 1.5% scale-in, disabled is 50% opacity. `loading` swaps in a centered spinner while keeping the label's width.

- **Primary:** accent fill, inverse ink, 44px tall (md) — the light-on-dark pill. Hover drops to graphite secondary, press rises to graphite ink.
- **Secondary:** `surface-soft` fill, hairline border, full-ink text; hover firms the border and moves to `bg-hover`. The workhorse inside cards (`size="sm"`, 40px).
- **Ghost:** transparent, `muted` → `text` on hover; for cancel and low-stakes actions.
- **Danger:** tonal pill — `danger` ink, 10% danger fill and a `danger` hairline; the hairline and tint firm on hover. Without a red hue, the outline and copy carry the warning instead of a second filled accent.

### Settings section (open)

No panel. The section is an `h2` title over a plain-prose description (one sentence on what the section controls), closed by a hairline. Groups are micro labels over open rows. The section is a focusable deep-link target (`scroll-mt`, `tabIndex=-1`). The state of the screen lives in the persistent save-status line at the page header, not in repeated per-card copy.

### Rows

Label-left (body-strong + optional caption chip), control-right; 16–20px vertical padding, hairline dividers between, no horizontal inset. Toggle rows make the whole line a `<label>` with the switch pinned right; selects are quiet filled pills, not bordered boxes.

### Inputs & selects

Text input: 44px, 26px corners, `surface-soft`, faint placeholder, hover firms the border, invalid turns it `danger`. Pill select: 40px, `surface` fill, 14px chevron in `muted` pinned right, native dropdown. Color field: 32px swatch, `rounded-md`, hairline. Secrets mask to a 16px square eye toggle inside the field; the stored state collapses to a success line ("✓ Stored in your keychain ••••••••") plus replace/remove buttons.

### Switch

44×24px pill track (`bg-hover` + hairline off, accent on, border drops when checked); 20px thumb rides from `text` (with poster shadow) to `inverse` on top of the accent.

### Segmented control / tabs

Underline tabs are the default for page navigation: a hairline baseline across the list, the active trigger in full ink with a 2px accent baseline, no container. The segmented pill remains for compact binary choices inside media overlays; active is filled ink with inverse text.

### Badges & chips

Badge: uppercase micro pill with 15% status tint and full status ink (neutral variant: `bg-raised` + hairline + `muted`) — connection state lives here. Chip: lowercase caption pill (`bg-raised`) inline after row titles.

### Range slider (`range-vela`)

New utility tokenized during this build: a 4px `surface-strong` rail with accent progress, a 16px thumb (`text` → `accent` on hover, 1.12× on press, 2px accent focus outline), disabled at 50%. Use it on native `input[type=range]`; never strip a control to `appearance-none` without it.

### Dialogs

26px corners, `surface` fill, hairline, popover shadow, 62% blurred scrim (`z-overlay` scrim → `z-modal` panel on the single stacking ladder). p-6 header (h3 title, body description, sm icon-button close), px-6 pb-6 body; centered 640px or right-anchored 420px sheet. Destructive confirmations cancel-left, danger-right.

### Page header

Fluid page title (600), body description in `muted` at the reading measure, actions aligned right; no kicker or eyebrow above the title. On the settings screen the action slot is the persistent save-status line (`caption`, `muted`, switching to `danger` on failure, `role="status"`), replacing any Save button.

### Top bar (the Dock)

One floating capsule carrying the logo mark, destinations, search and settings; the active destination is a sliding soft-ink segment, not a second pill row. At the top of the page the bar is transparent so the hero runs to the edge; the destinations sit on the screen's centre line and the bar keeps the same page gutter as page content. On scroll it gains a denser surface, a hairline and a popover shadow. Below `md`, navigation collapses into a menu anchored to the capsule. The Dock is the one page-level chrome surface — it does not license cards elsewhere.

### Media bands and cards

Heroes and feature bands run `bleed-page` and stay dark in both themes; the home hero reserves room for its own actions above the bottom dock, and the Continue rail is the first band beneath it. Posters are media artifacts: a quiet `rounded-md` image, metadata below, no card fill, no docked shadow. Rails page with ghost arrow buttons on pointer devices; below `sm` the header keeps See all and drops the arrows, with a background-colored fade at each scroll edge instead.

### Motion

120/180/260/400ms on one standard ease (default is `--ease-out`); exits ≤ enters. `prefers-reduced-motion` and the in-app switch zero every duration and linearize every easing. `--ease-spring` overshoot is a legacy carry-over, not a default — see Do's and Don'ts.

**Class-composition contract:** all conditional styling flows through `cn()` (`src/lib/utils/cn.ts`), whose tailwind-merge is extended with Vela's `text-*` font-size and text-color class groups. This is what lets `text-small` + `text-inverse` coexist on accent-filled buttons — stock tailwind-merge collapsed them and blanked primary-button labels. Components must merge classes with `cn()`, never string-concatenate.

## Do's and Don'ts

### Do:

- **Do** keep docked content on the page: a heading, a description, a hairline, rows. That is the section.
- **Do** treat the Dock as the only floating chrome surface; page sections still have none.
- **Do** use generated token utilities (`bg-surface-soft`, `text-muted`, `h-control-lg`, `max-w-settings`) or `var(--token)`; add a token to `tokens.css` + `@theme inline` + `#/dev/ui` before using any new value.
- **Do** combine classes through `cn()` so Vela's font-size and text-color groups survive the merge.
- **Do** keep primary actions at the 44px pill (`--control-lg`/`--hit-target`); compact controls may run 32–40px but keep 8px between targets.
- **Do** use status tones and `--star` only for real status, and check every surface in both themes plus the media layer's fixed-dark values.
- **Do** reserve surfaces and shadows for media artifacts (posters, stills, logos) and layers that float (dialogs, menus, player chrome).
- **Do** run media bands full-bleed (`bleed-page`) with their content on the page gutter.

### Don't:

- **Don't** wrap a page section in a rounded panel, and never nest one surface inside another. If a row can sit on the page, it must.
- **Don't** add a second navigation bar or a second floating chrome capsule; one Dock is the whole system.
- **Don't** write raw hex, `text-[Npx]`, `rounded-[Npx]`, `z-[N]` or off-ladder radii in feature components (only exception on record: `SUBTITLE_DEFAULT_COLOR`, which is user data).
- **Don't** decorate with color: no gradient outside the media layer and the avatar fallback, no status tone without a state to report, no second accent competing with the artwork.
- **Don't** ship a label below 12px or replace the 550/650 optical weights with 500/700.
- **Don't** make a control's state hover-only — hover is additive; focus-visible and active states are required, and the global 2px accent focus ring stays intact.
- **Don't** adopt `--ease-spring`'s overshoot as a routine easing for new surfaces; the shipped default is `--ease-out` at `--dur-fast`/`--dur-base`. (Pre-existing advisory, recorded honestly — the token remains for its current uses.)
- **Don't** branch components on the active theme; semantic tokens already swap, and the media layer intentionally does not.
