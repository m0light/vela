---
version: 1
slug: "src-features-settings-settings-screen-tsx"
primary_target: "src/features/settings/settings-screen.tsx"
related_targets: []
---

# Settings screen — rebuild

Scope: full rebuild of the settings surface at route `#/settings` — BUILT and
finish-reviewed (disposition: ship, 2026-12-01).
Primary target: `src/features/settings/settings-screen.tsx`. Mode: **Operate**.

## Audience, job, constraints

Household, non-technical viewers who open Settings occasionally to change one
thing. Job: find the setting, see what it's currently set to, change it, and
leave. Failure modes named by the user: harder to find things than before,
feels off-brand, too technical.

Constraints: every setting in `settingsSchema` stays reachable and saves
exactly as today (auto-save, optimistic, status in the header); inherit the
committed token world in `DESIGN_TOKENS.md` — no new palette, type, or radius;
plain-language labels; deep links keep working; `pnpm check` stays green.

Memorable moment: the state lines — a card tells you what your settings are
before you touch a control.

Resolved at finish: in-page search/filter still not in this build; DESIGN.md
is now written from the built world by the documenter.

## Direction contract

### THESIS

Settings as a status board: every topic card answers "what is it set to right
now?" before it asks you to change anything. Refuses the category-default
tabbed panel — a vertical tab rail over a label-left/control-right row list
where the current state is unreadable until you inspect each control one by
one.

### OWN-WORLD

Vela's committed tokens, unchanged: near-black ground `#08080a` with `#0c0c0f`
cards on hairline borders; the Inter scale (page-title clamp, 20px card titles,
15/13/12 body steps, intentional 550/650 weights); status hues only for real
status (success = connected/included/configured); light-on-dark accent for
primary actions; 18px card radius, pill controls, 44px targets; a two-column
grid at 1240px max with 20px gutters; 24px card padding on a 16px row rhythm.
Signature move: **the state line** — each card header states its whole cluster
in one muted sentence ("Autoplay on · Quality adapts to your connection"),
with value chips and status badges repeating that state on every row.

### STORY

A viewer opens Settings to change one thing: they scan plain card titles
(Watching, Appearance, Your region, Connected services, This device,
Profiles), read what is currently true from the state lines, flip the one
control, and watch "All changes saved" confirm in the header. Nothing they
need hides behind a tab or an "advanced" drawer.

### FIRST VIEWPORT

At 1440×900 inside the AppShell top bar: the page header (H1 "Settings",
sub-line "Control what Vela loads, how it plays, and where your data lives.",
"All changes saved" status right), then the two-column card grid — row one
Watching + Appearance, row two Your region + Connected services fully visible,
row three This device + Profiles clipped at the fold so the screen reads as
having more. Controls live on the card faces: theme segmented control, 44px
toggles, value chips, secondary buttons (Connect, Copy path, Clear).

### FORM

Topic cards — 5th of 7 grounded structures on my ordered list; dealt by the
roll and locked by the user over the "I want to…" launcher and Everyday /
Everything. seed:b98b4287a2aabb4a

### FINISH

unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
