# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

The primary user is a household of non-technical viewers running Vela on a
personal computer: people who set the app up once, occasionally adjust how it
behaves (region, playback, subtitles, who is watching), and otherwise expect it
to work without attention. The maintainer is a secondary audience and is not the
user this interface is designed for.

## Product Purpose

Vela is a local-first desktop media hub that plays public-domain films and your
own library (Jellyfin), streams via licensed embed sources, keeps all data and
secrets on-device, and collects no telemetry. Success means a household member
can find, start, and finish watching something — and adjust the app when needed —
without help, and without the app ever phoning home.

## Positioning

A media hub with no accounts, no cloud, and no telemetry: the catalog, the
library, the secrets (API keys, credentials) and the watch history all live on
the device. Availability data is linked to licensed services rather than hosted,
and the app says so plainly. A neighboring product built on accounts and a
backend could not truthfully copy the "nothing leaves this machine" promise.

## Operating Context

- Desktop (Electron) is the shipping environment; a browser preview
  (`pnpm dev:web`) is used for development and shares the same renderer.
- Settings are visited rarely: mostly during first-run onboarding, then when
  something needs changing (a new subtitle preference, a profile for a child, a
  server connection, a storage path).
- Viewing happens in the evening at home on a personal computer; the app has
  light and dark themes and a reduce-motion switch for comfort.
- First run goes through onboarding (region/language, optional TMDB key,
  optional Jellyfin); the Settings screen is where all of that is revisited.
- Data is a local SQLite database plus `secrets.json` under Electron's
  `userData`; browser-preview data is disposable and clearly labelled as such.

## Capabilities and Constraints

- Catalog metadata comes from TMDB when a credential exists, otherwise from
  bundled samples whose negative IDs must never be sent to TMDB.
- Playback runs through licensed embed sources in-app, with native resolvers in
  Electron and an iframe fallback in the browser preview.
- Subtitles come from OpenSubtitles (key + account) and Wyzie (key); credentials
  are stored in the system keychain and are never returned to the renderer.
- Profiles (including kids profiles) keep separate lists and progress; kids
  profiles always exclude adult titles.
- Jellyfin connects a personal server for library playback and progress sync.
- Persistence goes through the `Repository` boundary only; the browser preview
  mirrors it with an in-memory implementation.
- Settings save automatically and optimistically; there is no explicit
  Save button, and failures surface as a saved/failed status.
- Interface copy lives in `src/lib/strings.ts`; components consume tokens, never
  raw colours. (Design-system detail, recorded because it constrains any
  interface work.)
- Open decision: no specific accessibility standard has been adopted beyond the
  contrast/target/focus rules already encoded in the token contract.

## Brand Commitments

- Name: **Vela**. Wordmark and play-mark logo in the top bar.
- Voice: plain, honest, unhurried. It explains consequences before they happen
  ("Stored in your system keychain, never in the app database") and admits
  limits instead of overclaiming. Binding phrases on record: "One catalog.
  Three honest sources." and "Vela collects no telemetry and sends no analytics."
- Commitment: never imply hosting of third-party content; never fabricate
  availability, ratings, or endorsements.

## Evidence on Hand

- `DESIGN_TOKENS.md` + `src/styles/tokens.css` — a complete, documented token
  contract (type scale, colour with verified contrast, spacing, radii,
  controls, motion, z-index) and a design-system QA page at `#/dev/ui`.
- `src/lib/strings.ts` — all user-facing copy, including every settings label
  and hint.
- `src/lib/settings/schema.ts` — the full settings surface (zod schema with
  defaults) and onboarding copy.
- Screenshots of the incumbent Settings screen captured under
  `.impeccable/review/`.
- Absences future work must not fabricate: no user research, no analytics, no
  testimonials, no measured task times, no brand asset library beyond the logo
  in code.

## Product Principles

1. Local by default — data, secrets and history stay on the device; nothing
   leaves it, ever.
2. Honest sources — link to licensed services and public-domain films, and say
   plainly what the app does and does not do.
3. Set once, then forget — the app should need attention rarely, and when it
   does, the way to change it should be obvious to a non-technical viewer.
4. Plain language over jargon — explain what a setting does and what it
   affects before asking for a decision.
5. The library is the product — the interface serves the catalog and the
   player, never the other way round.

## Accessibility & Inclusion

Non-technical household users of varying technical confidence and (implied)
varying eyesight; large-enough targets and readable contrast are required in
practice. No specific accessibility standard has been adopted yet — record it
as an open decision rather than assuming WCAG conformance. The existing token
contract already enforces contrast ≥ 4.5:1, 44 px hit targets, visible focus,
text reflow, and a reduced-motion path.
