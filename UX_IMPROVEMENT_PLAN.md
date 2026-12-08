# Vela UX Improvement Plan

> Status: audit complete, implementation complete.
> Scope: user-facing experience across the current desktop/browser-preview app.
> Baseline: `pnpm check` passes (typecheck, lint, 133 tests), Lighthouse Accessibility 0.97 on Home and 0.96 on Settings.
>
> **Update (2026-11-30):** The subtitle implementation was removed and rebuilt
> from scratch with embedded tracks plus OpenSubtitles and Wyzie search.
> Subtitle references below describe the previous system.

## How this plan was produced

- Read the full `src` tree: routes, features, layout, media components, UI primitives, settings, platform adapters, repositories, and tests.
- Drove the app in the browser preview on `localhost:1420`.
- Ran Lighthouse on Home and Settings.
- Verified several findings live (sample-title 404, malformed `srcset`, start-page not honored, reduced-motion no-op, sidebar shortcut not persisted, clear-cache no-op).

The implemented screens are visually consistent. The main UX risk is that several visible controls and navigation items are dead ends, so the app looks more complete than it is.

## Priority legend

| Priority | Meaning                                                               |
| -------- | --------------------------------------------------------------------- |
| P0       | Broken, misleading, or dead-end behavior. Fix before adding features. |
| P1       | Missing core user flows.                                              |
| P2       | Feedback, state handling, resilience, and trust.                      |
| P3       | Accessibility.                                                        |
| P4       | Visual and copy polish.                                               |
| P5       | Performance and maintenance.                                          |

---

## P0 — Fix first

### [x] 1. Stop linking sample titles to real TMDB detail pages

**Problem**

- `src/data/offline-catalog.json` uses synthetic IDs (`9001`–`9012`).
- `src/components/media/media-card.tsx` always links to `/title/:type/:id`.
- `src/features/title/title-screen.tsx` always fetches TMDB.
- Live proof: clicking “The General” on `/free` resulted in a TMDB 404 and the “We couldn’t find that title” state.
- The same applies to Home/Movies/TV/Search whenever they fall back to sample data.

**Fix**

- Add a source discriminator (`source: 'sample'` or `isSample`) to bundled items.
- Render a local sample-detail screen or non-clickable cards for samples.
- Never call TMDB for synthetic IDs.
- Alternatively, replace synthetic IDs with verified TMDB IDs and ensure the detail exists.

**Acceptance**

- Every card in keyless/limited mode opens a useful screen.
- No TMDB request is made for synthetic IDs.
- Add a regression test for navigating from `/free` to a sample item.

**Files**

- `src/data/offline-catalog.json`
- `src/lib/api/offline/catalog.ts`
- `src/components/media/media-card.tsx`
- `src/features/title/title-screen.tsx`
- `src/routes/free.tsx`

---

### [x] 2. Wire the Free page to the verified public-domain catalog

**Problem**

- `src/routes/free.tsx` imports `offlineCatalog`, not `src/data/public-domain.json`.
- `src/data/public-domain.json` is empty and imported nowhere.
- `scripts/curate-archive.mjs` produces candidates, but there is no loader for the verified list.
- Copy says “playable right here,” but no playback exists.

**Fix**

- Load and render `public-domain.json`.
- Add playable archive sources when available.
- Empty state: explain that no rights-verified titles are bundled yet and link to the curation process.
- Rename the page to “Samples” until a real free catalog exists.

**Acceptance**

- The Free page shows the verified catalog, or an honest empty state.
- No non-public-domain sample title appears under “Free.”

**Files**

- `src/routes/free.tsx`
- `src/data/public-domain.json`
- `scripts/curate-archive.mjs`

---

### [x] 3. Build the profile menu and profile switching

**Problem**

- `src/components/layout/top-bar.tsx:65` renders a “Profile menu” button with no handler.
- `switchProfile` in `src/lib/profile/provider.tsx` is never used.
- `src/features/settings/settings-screen.tsx:216` says profiles are managed from the profile menu, which does not exist.

**Fix**

- Add an avatar dropdown with profile list, switch, create/manage, and Settings.
- Make the sidebar avatar the same trigger.
- Invalidate profile-scoped queries (`watchlist`, `progress`, `history`) on switch.
- Close the menu and show a short toast after switching.

**Acceptance**

- The profile control opens a usable menu on both top bar and sidebar.
- Switching profiles changes the active profile and reloads profile-scoped data.
- No Settings copy references a nonexistent menu.

**Files**

- `src/components/layout/top-bar.tsx`
- `src/components/layout/sidebar.tsx`
- `src/lib/profile/provider.tsx`
- `src/features/settings/settings-screen.tsx`

---

### [x] 4. Implement Library / My List / Continue

**Problem**

- `src/routes/library.tsx` renders `PlaceholderPage` with six permanent pulse skeletons.
- `?tab=continue` from the sidebar is ignored.
- `watchlist`, `progress`, and `history` repository methods have no UI consumer.

**Fix**

- Implement tabs: My List, Continue, History (and Downloads if that feature is enabled).
- Add empty states and counts.
- Support remove-from-list and resume actions.
- Until implemented, remove the skeleton and label the page “not available yet.”

**Acceptance**

- Library no longer looks like it is loading forever.
- My List and Continue work end to end with the existing repositories.

**Files**

- `src/routes/library.tsx`
- `src/lib/db/types.ts`
- `src/lib/db/sqlite.ts`
- `src/lib/db/memory.ts`
- `src/components/layout/sidebar.tsx`

---

### [x] 5. Finish or remove the Jellyfin setup flow

**Problem**

- Onboarding “Connect Jellyfin” only navigates to `/settings`.
- Settings shows “Not connected” with no connect form.
- `strings.settings.reconnect` is unused.
- The user can bounce between onboarding and Settings without ever connecting.

**Fix**

- Add an inline connection form: server URL, username/token, test connection, save, server name, sync toggle, disconnect.
- Store the token in the keychain and the base URL in settings.
- Or remove the Jellyfin step and the Settings row until the feature exists.

**Acceptance**

- A user can go from onboarding to a connected Jellyfin server without leaving the flow.
- Connection failures are explained and retryable.

**Files**

- `src/features/onboarding/onboarding-screen.tsx`
- `src/features/settings/settings-screen.tsx`
- `src/lib/settings/schema.ts`
- `src/lib/platform/types.ts`

---

### [x] 6. Replace placeholder routes with honest states

**Problem**

- `PersonPage`, `GenrePage`, and `/watch/:sourceId` are placeholders.
- Cast links go to `PersonPage`; the result is an indefinite skeleton.
- `/watch/:sourceId` explicitly says the real player arrives in M6.
- `PlaceholderPage` defaults to a six-card pulse skeleton.

**Fix**

- Implement the routes, or remove/hide links to them.
- Use `EmptyState` with a clear “not available yet” message instead of a loading skeleton.
- Make genre badges real links only when the genre page exists.

**Acceptance**

- No user-visible navigation target leads to an indefinite loading screen.
- Dead links are removed or clearly labeled.

**Files**

- `src/routes/person.tsx`
- `src/routes/genre.tsx`
- `src/routes/watch.tsx`
- `src/components/layout/placeholder-page.tsx`
- `src/features/title/cast-rail.tsx`
- `src/features/title/title-hero.tsx`

---

### [x] 7. Make episodes playable

**Problem**

- `src/features/title/seasons-section.tsx` renders episode rows with no play action.
- The only Play button starts S1E1 via `title-hero.tsx:46` (`detail.seasons?.[0]`, which may be season 0/specials).
- There is no selected-episode state or resume marker.

**Fix**

- Add a play button per episode.
- Choose the first real season (`seasonNumber > 0`) for the primary Play action.
- Store selected season/episode in the URL or query.
- Add next/previous episode and watched/progress indicators.

**Acceptance**

- A user can start any listed episode directly.
- TV Play no longer starts specials by accident.

**Files**

- `src/features/title/seasons-section.tsx`
- `src/features/title/title-hero.tsx`
- `src/lib/utils/vidlink.ts`

---

### [x] 8. Wire or remove no-op settings

**Problem**

- These settings exist in schema and Settings UI but have no consumer:
  - `preferredQuality`
  - `autoplayNext`
  - `autoplayPreviews`
  - `subtitleLanguage`
  - `subtitleSize`
  - `jellyfin.syncProgress`
- `StreamingApiKey` has no feature at all.

**Fix**

- Wire settings into a real player, or disable/remove them with a clear “Not yet supported” note.
- Add a persisted `preferredServer` if the player source should survive navigation.
- Remove `StreamingApiKey` or explain exactly what consumes it.

**Acceptance**

- Every visible control changes observable behavior.
- No setting claims to affect playback while the player ignores it.

**Files**

- `src/lib/settings/schema.ts`
- `src/features/settings/settings-screen.tsx`
- `src/features/title/player-dialog.tsx`
- `src/lib/utils/vidlink.ts`

---

### [x] 9. Honor the Start page after onboarding

**Problem**

- Only `src/features/onboarding/onboarding-screen.tsx:90` reads `settings.startPage`.
- `src/App.tsx` has no boot redirect.
- Live proof: set Start page to `/movies`, reload, and the app stayed at `#/`.

**Fix**

- After settings load, perform a one-time redirect to `startPage` when the initial route is `/`.
- Do not override deep links or back/forward navigation.
- Remove `/library` from `START_PAGES` until it works.

**Acceptance**

- A fresh launch opens the chosen start page.
- Deep links still open their target.

**Files**

- `src/App.tsx`
- `src/features/onboarding/onboarding-screen.tsx`
- `src/lib/settings/schema.ts`

---

### [x] 10. Make Reduce motion affect the app

**Problem**

- `src/lib/theme/ThemeProvider.tsx:16` sets `data-reduce-motion`, but no CSS targets it.
- Only `prefers-reduced-motion` is handled.
- Live check: a card transition stayed at `0.18s` with the setting enabled.

**Fix**

- Add `[data-reduce-motion="true"]` overrides for durations and animations.
- Disable autoplay/preview motion under the setting.
- Keep the OS-level media query working.

**Acceptance**

- Toggling the setting immediately stops non-essential transitions and animation.
- A computed-style test covers the behavior.

**Files**

- `src/lib/theme/ThemeProvider.tsx`
- `src/styles/tokens.css`
- `src/styles/index.css`

---

### [x] 11. Fix “Clear cached metadata”

**Problem**

- `src/features/settings/settings-screen.tsx:224` calls `clearExpired(0)`, which deletes rows with `expires_at <= 0` — effectively nothing.
- The metadata cache is never written by the TMDB client.
- The toast says “Save” instead of “Cache cleared.”
- The action is not awaited and has no confirmation.

**Fix**

- Add `clearAll()` or call `clearExpired(Date.now())` if only expired rows should go.
- Await the operation, handle errors, confirm first, and use the correct toast.
- Either use the cache in the TMDB client or remove the control until caching is real.

**Acceptance**

- The button produces a real, observable result.
- Failure is surfaced.
- The toast matches the action.

**Files**

- `src/features/settings/settings-screen.tsx`
- `src/lib/db/types.ts`
- `src/lib/db/sqlite.ts`
- `src/lib/db/memory.ts`
- `src/lib/api/tmdb/client.ts`

---

### [x] 12. Fix responsive image descriptors

**Problem**

- `src/lib/api/tmdb/images.ts:15` outputs `...w342.jpg w342` instead of `...w342.jpg 342w`.
- Chrome drops every candidate and logs warnings.
- Responsive images never select the larger source.

**Fix**

- Map size names to numeric width descriptors (`w342` → `342w`).
- Handle `original` explicitly.
- Add a unit test for `imageSrcSet`.

**Acceptance**

- No `srcset` warnings.
- The browser selects the expected candidate at different viewport/DPR.

**Files**

- `src/lib/api/tmdb/images.ts`
- `src/lib/api/tmdb/images.test.ts` (new)

---

### [x] 13. Include language in locale-dependent query keys

**Problem**

- `qk.trending`, `qk.list`, `qk.infiniteList`, `qk.title`, and `qk.season` omit `language` (`src/lib/api/query-keys.ts:11`).
- Hooks pass the new locale but reuse cached English data.
- Search keys include language, so search updates while Home/Browse/Title do not.

**Fix**

- Include language (and country where relevant) in all locale-dependent keys.
- Invalidate relevant caches when settings change.
- Add tests that changing language refetches Home and Title.

**Acceptance**

- Changing language updates Home, Movies, TV, and title metadata on the next load.
- No stale-language data remains behind an unchanged key.

**Files**

- `src/lib/api/query-keys.ts`
- `src/features/catalog/use-home-catalog.ts`
- `src/features/catalog/use-browse-catalog.ts`
- `src/features/title/use-title.ts`

---

### [x] 14. Make search fallbacks visible and honest

**Problem**

- `src/routes/search.tsx:53` falls back to bundled results on live-search error.
- `showSampleBadge={!hasKey}` becomes false when a key exists, so sample cards look live.
- `src/components/layout/command-palette.tsx:174` does the same without any badge.

**Fix**

- Show a banner: “Live search failed — showing bundled matches.”
- Badge fallback results as samples.
- Offer retry.
- Link to Settings if the failure is a missing/invalid key.

**Acceptance**

- Users always know whether results are live or bundled.
- No fallback result silently links to a 404.

**Files**

- `src/routes/search.tsx`
- `src/components/layout/command-palette.tsx`
- `src/components/media/media-grid.tsx`

---

### [x] 15. Make playback failures recoverable

**Problem**

- `src/features/title/player-dialog.tsx` renders an iframe with no loading, timeout, error, or fallback state.
- Play is offered for every title without an availability check.
- The chosen server resets on navigation.
- Trailer `allow` omits `fullscreen`; autoplay ignores `autoplayPreviews`.

**Fix**

- Add a loading overlay and a timeout-based “player did not load” state.
- Offer retry and “Open in browser.”
- Persist the preferred server.
- Add `fullscreen` to the trailer `allow` list.
- Honor `autoplayPreviews`.
- Label the primary action “Play on {server}.”

**Acceptance**

- A blocked or missing player never leaves a silent black box.
- Server choice survives navigation.
- Settings that affect playback actually do.

**Files**

- `src/features/title/player-dialog.tsx`
- `src/features/title/trailer-dialog.tsx`
- `src/features/title/title-hero.tsx`
- `src/lib/utils/vidlink.ts`
- `src/lib/utils/youtube.ts`

---

## P1 — Missing core flows

### [x] 16. Add watchlist actions everywhere

- Add/remove from My List on title hero and media cards.
- Use `strings.actions.addToList` / `removeFromList`, currently unused.
- Add optimistic updates and success/error toasts.
- Invalidate the watchlist query.

**Files:** `title-hero.tsx`, `media-card.tsx`, `db/types.ts`

### [x] 17. Add Continue Watching and progress

- Add a Home rail and Library tab for in-progress titles.
- Show `ProgressBar`, percentage, and resume action.
- Use existing `progress` repository and `resumeAt` helpers.

**Files:** `home.tsx`, `library.tsx`, `lib/playback/progress.ts`, `components/ui/progress-bar.tsx`

### [x] 18. Persist and resume playback position

- Use `resumeAt` and `shouldSaveProgress` in the player.
- Pass `startAtSeconds` for supported sources.
- For iframe embeds, document the limitation or use an embed API that reports progress.

**Files:** `lib/playback/progress.ts`, `player-dialog.tsx`, `lib/utils/vidlink.ts`

### [x] 19. Implement people search and person pages

- The palette promises “people,” `/search/multi` filters people out, and `PersonPage` is a placeholder.
- Add people results and a person detail page, or remove the promise.
- Make cast-rail links non-navigable until the page exists.

**Files:** `command-palette.tsx`, `routes/search.tsx`, `routes/person.tsx`, `cast-rail.tsx`, `api/tmdb/endpoints.ts`

### [x] 20. Add browse filters, sort, and genres

- Movies/TV copy promises filtering “your way” and “every genre,” but only popular is fetched.
- Use the existing `qk.discover` and `DiscoverFilters` types.
- Add sort, genre, year, and rating filters.
- Preserve filters in the URL.

**Files:** `browse-screen.tsx`, `use-browse-catalog.ts`, `query-keys.ts`, `endpoints.ts`

### [x] 21. Make “See all” match the rail

- Home trending/popular/top-rated all currently link to `/movies`.
- Add list-specific query links (`?sort=top_rated`, etc.) and honor them.

**Files:** `use-home-catalog.ts`, `routes/movies.tsx`, `routes/tv.tsx`

### [x] 22. Add Home personalization

- Continue Watching.
- My List.
- Because you watched.
- Recently viewed.

**Files:** `home.tsx`, `use-home-catalog.ts`, DB repositories

### [x] 23. Enrich the title page

- Show certification/age rating (`release_dates`/`content_ratings` are fetched but not mapped).
- Use `imdbId` and `homepage` for external links.
- Make provider chips actionable.
- Add share/copy link.
- Add ratings/thumbs using the existing `ratings` repository.

**Files:** `mappers.ts`, `title-hero.tsx`, `availability-panel.tsx`, `db/types.ts`

### [x] 24. Build profile management

- Create, rename, delete, switch.
- Kids profile and optional PIN.
- Profile-scoped data and query invalidation.

**Files:** `lib/profile/provider.tsx`, `settings-screen.tsx`, `db/types.ts`

### [x] 25. Add update UI

- The updater is configured but there is no check/status UI.
- Configure the electron-updater publish target.
- Add “Check for updates” in About and an optional background check.

**Files:** `electron/ipc.ts`, `electron-builder.yml`, `settings-screen.tsx`

### [x] 26. Implement or hide downloads

- `platform.download()` and the `downloads` table exist but have no UI.
- Add a downloads queue/page, or remove the unused surface until planned.

**Files:** `lib/platform/types.ts`, `lib/db/types.ts`, `settings-screen.tsx`

### [x] 27. Add onboarding replay/reset

- Users who skip cannot see onboarding again.
- Add “Show welcome again” or a reset action in Settings → Data.

**Files:** `onboarding-screen.tsx`, `settings-screen.tsx`

### [x] 28. Add narrow-window navigation

- The sidebar is `hidden md:flex`; `strings.nav.openMenu` is unused; no hamburger exists.
- Native min width hides this today, but web/narrow windows have no navigation.
- Add a slide-over menu or bottom nav.

**Files:** `app-shell.tsx`, `sidebar.tsx`, `top-bar.tsx`

---

## P2 — State, feedback, resilience

### [x] 29. Use skeletons consistently

- Home/Search/Browse use plain “Loading…” text.
- Add skeletons matching `TitleSkeleton` and announce with `role="status"`.

**Files:** `home.tsx`, `search.tsx`, `browse-screen.tsx`

### [x] 30. Separate “no key” from “request failed”

- `useHomeCatalog` and `useBrowseCatalog` treat any single failure as “limited.”
- Banner copy always blames a missing key.
- Degrade per rail; add distinct offline/error states with retry.

**Files:** `use-home-catalog.ts`, `use-browse-catalog.ts`, `home.tsx`, `browse-screen.tsx`

### [x] 31. Add actionable error states

- `ErrorState` only offers “Try again.”
- For `missing_key` / `invalid_key`, show “Open Settings → Connections.”
- `strings.actions.openSettings` is currently unused.

**Files:** `error-state.tsx`, `search.tsx`, `title-screen.tsx`, `availability-panel.tsx`

### [x] 32. Surface settings save failures

- `useSettings` drops mutation errors.
- Key save/remove rejections are unhandled.
- The subtitle-language field writes on every keystroke and reverts invalid input.
- Add pending/error feedback and local draft state for text fields.

**Files:** `use-settings.ts`, `settings-screen.tsx`

### [x] 33. Improve key management

- Validate before save or add “Test key.”
- Show/hide password.
- Replace-key flow (`strings.settings.replaceKey` unused).
- Confirm removal.

**Files:** `settings-screen.tsx`, `use-secret-status.ts`, `api/tmdb/client.ts`

### [x] 34. Finish infinite-list UX

- Add end-of-results message.
- Dedupe by `mediaType:id`.
- Add next-page error/retry.
- Add a result count where useful.

**Files:** `infinite-media-grid.tsx`, `search.tsx`, `use-infinite-scroll.ts`

### [x] 35. Fix route error handling

- `App.tsx` uses the failing page or `NotFoundPage` as `errorElement`.
- A route crash can re-render the failing page or say “We couldn’t find that page.”
- Create a real `RouteErrorPage`; pass `resetKey`.

**Files:** `App.tsx`, `error-boundary.tsx`

### [x] 36. Make startup failure recoverable

- `PlatformProvider` shows raw error text with no retry or diagnostics.
- Add retry, “Copy diagnostics,” and a concise explanation.

**Files:** `lib/platform/provider.tsx`, `errors.ts`

### [x] 37. Improve onboarding error handling

- Network, keychain, and DB failures are all reported as “That key didn’t work.”
- Add distinct messages, a test button, password reveal, step progress, and confirm before Skip discards a typed key.

**Files:** `onboarding-screen.tsx`, `strings.ts`

### [x] 38. Show rate-limit countdown

- `AppError.retryAfter` is parsed but never shown.
- Add “Try again in Ns” and disable retry until then.

**Files:** `errors.ts`, `error-state.tsx`, `query/client.ts`

### [x] 39. Set document title, language, and focus

- `document.title` is always “Vela.”
- `html lang` never changes.
- Move focus to the new `h1` after route changes.
- Give `main` `tabIndex={-1}` so the skip link works reliably.

**Files:** `App.tsx`, `app-shell.tsx`, route screens

### [x] 40. Persist sidebar state from every path

- `Ctrl+B` and the palette toggle only update the Zustand store.
- `sidebarCollapsed` is not persisted.
- Live test: stored value stayed `false` after shortcut collapse.
- Route all toggles through the settings-backed action.

**Files:** `lib/stores/ui.ts`, `app-shell.tsx`, `command-palette.tsx`, `use-global-shortcuts.ts`

### [x] 41. Polish shortcuts and palette behavior

- Do not open palette/shortcuts on top of an open modal.
- Add `G then S` and `G then L`.
- Add arrow-key hints and a “Searching…” indicator.

**Files:** `use-global-shortcuts.ts`, `command-palette.tsx`

### [x] 42. Add real empty and end states

- End of results.
- No more episodes/seasons.
- Library empty states with a CTA.
- Search empty suggestions.

**Files:** `search.tsx`, `library.tsx`, `seasons-section.tsx`, `empty-state.tsx`

---

## P3 — Accessibility

### [x] 43. Raise faint-text contrast

- `--text-faint` (`#6d717a`) on `--bg-elevated` is **3.8:1** at 11–13px.
- Lighthouse flags sidebar group labels and the search placeholder.
- Raise to roughly `#858993` or use `--text-muted`.

**Files:** `src/styles/tokens.css`, affected components

### [x] 44. Fix accessible-name mismatches

- Top search button has `aria-label="Search"` but visible text is the placeholder + `⌘K`.
- Poster cards have `aria-label="Title, Year"` but visible text includes type/sample badge.
- Remove overrides or make them match visible text.

**Files:** `top-bar.tsx`, `media-card.tsx`

### [x] 45. Add combobox semantics to the command palette

- The input has `aria-activedescendant` but no `role="combobox"`, `aria-expanded`, or `aria-autocomplete`.
- Add full combobox/listbox semantics and group labels.

**Files:** `command-palette.tsx`

### [x] 46. Honor the Reduce motion setting

- Same fix as P0 #10.
- Include a test.

**Files:** `ThemeProvider.tsx`, `styles/tokens.css`, `styles/index.css`

### [x] 47. Use platform-correct shortcut glyphs

- The top bar hardcodes `⌘K`.
- Show `Ctrl K` on Windows/Linux.

**Files:** `top-bar.tsx`, `command-palette.tsx`

### [x] 48. Replace the sidebar gear icon

- The collapse control uses a Settings gear.
- Use `PanelLeftClose` / `PanelLeftOpen`.

**Files:** `sidebar.tsx`

### [x] 49. Improve rail keyboard behavior

- Arrow buttons only appear on hover/focus.
- Keep a visible-on-focus treatment.
- Consider Left/Right navigation within a rail.

**Files:** `rail.tsx`, `media-card.tsx`

### [x] 50. Update document language

- `html lang="en"` never changes.
- Update it from settings, or relabel the setting “Metadata language” because the UI remains English.

**Files:** `ThemeProvider.tsx`, `settings-screen.tsx`, `index.html`

### [x] 51. Do not expose dead controls

- The profile button is reachable by screen readers but does nothing.
- Remove it or implement it (P0 #3).

**Files:** `top-bar.tsx`, `sidebar.tsx`

---

## P4 — Visual and copy polish

### [x] 52. Improve the Home hero

- Use the featured backdrop instead of gradient-only.
- Skeleton the hero while loading.

**Files:** `home.tsx`

### [x] 53. Improve media cards

- Show rating/type.
- Add hover actions (play/add).
- Add a progress bar for partially watched titles.
- Add rank for top-rated lists.
- Avoid displaying the year twice.

**Files:** `media-card.tsx`

### [x] 54. Add artwork polish

- Fade in images.
- Add `fetchPriority="high"` for priority artwork.

**Files:** `artwork.tsx`

### [x] 55. Polish title playback UI

- Distinct icons/copy for trailer vs play.
- Move server selection behind “More sources.”
- Replace the raw host-bracket sentence with plain copy.
- Add a season dropdown for 20+ seasons.
- Format air dates with `Intl.DateTimeFormat` (currently raw ISO).

**Files:** `title-hero.tsx`, `seasons-section.tsx`, `player-dialog.tsx`, `trailer-dialog.tsx`, `strings.ts`

### [x] 56. Make genres and providers actionable

- Genre badges should link when the genre page exists.
- Provider chips should link to JustWatch or a relevant provider page.
- Add external links for IMDb/official site.

**Files:** `title-hero.tsx`, `availability-panel.tsx`

### [x] 57. Polish the sidebar

- Replace the collapsed “V” glyph with the logo icon.
- Use styled tooltips instead of native `title`.
- Make the avatar a menu trigger.

**Files:** `sidebar.tsx`, `top-bar.tsx`

### [x] 58. Improve Settings layout

- Full-row clickable switches.
- A subtle “Saved” indicator.
- Deep-link tabs (`?tab=connections`) for banners/onboarding.
- Hide planned rows.
- Add open-data-folder/copy-path, update check, logs, and licenses.

**Files:** `settings-screen.tsx`, `app-shell.tsx`

### [x] 59. Polish onboarding

- Step progress.
- Back navigation.
- Password reveal.
- Test key.
- Explicit “using bundled key” state.

**Files:** `onboarding-screen.tsx`

### [x] 60. Make the Free page honest

- Rename to Samples while empty.
- Or show a real public-domain catalog with rights/attribution and playback.

**Files:** `free.tsx`, `public-domain.json`

### [x] 61. Improve empty/not-found pages

- Add a search field or suggestions, not just buttons.

**Files:** `not-found.tsx`, `empty-state.tsx`

### [x] 62. Move hardcoded copy into `strings.ts`

- Examples: `"Popular and top-rated films, filtered your way."`, `"Streaming API key"`, `"Small/Medium/Large"`, `"Planned for a later milestone."`, `"Save"`.
- Use or remove unused strings: `openMenu`, `replaceKey`, `keyValid`, `emptyHint`, `people`, `recent`, `addToList`.

**Files:** multiple route/feature files, `strings.ts`

### [x] 63. Align native window background

- `electron/window.ts` uses `#08080a`; CSS uses `#0a0b0d`.
- Align to avoid a startup flash.

**Files:** `electron/window.ts`, `src/styles/tokens.css`

### [x] 64. Decide on themes

- The app is dark-only.
- Expose a theme option or document the choice.

**Files:** `ThemeProvider.tsx`, `tokens.css`, `settings-screen.tsx`

---

## P5 — Performance and maintenance

### [x] 65. Virtualize long grids

- Use `@tanstack/react-virtual` for search/browse after many pages.
- Currently installed but unused.

**Files:** `media-grid.tsx`, `infinite-media-grid.tsx`

### [x] 66. Use or remove the metadata cache

- `metadata_cache` exists and has a clear control, but the TMDB client never writes it.
- Either persist catalog responses or remove the table and control.

**Files:** `api/tmdb/client.ts`, `db/types.ts`, `settings-screen.tsx`

### [x] 67. Prefetch on intent

- Prefetch title details/artwork on card hover/focus.
- Pass `AbortSignal` through `tmdbGet` so React Query cancellation works.

**Files:** `media-card.tsx`, `api/tmdb/client.ts`, `query/client.ts`

### [x] 68. Remove unused dependencies

- `framer-motion`
- `hls.js` (removed here, then restored for the native Vidy player)
- `react-hook-form`
- `@tanstack/react-virtual` (until used)

**Files:** `package.json`

### [x] 69. Add a boolean secret-presence command

- `useSecretStatus` reads secret values into the webview only to check presence.
- Add `secret_exists` and return booleans.

**Files:** `electron/secrets.ts`, `use-secret-status.ts`, `lib/platform/types.ts`

### [x] 70. Finish update configuration

- Configure the electron-updater publish target.
- Add a release/update check flow.

**Files:** `electron/ipc.ts`, `electron-builder.yml`

### [x] 71. Add regression tests for this plan

- Sample-title routing.
- Language cache invalidation.
- Clear-cache behavior.
- Start-page redirect.
- Sidebar persistence.
- Episode play.
- Watchlist/progress.
- Accessible names and contrast where feasible.

**Files:** relevant `*.test.tsx` / `*.test.ts`

### [x] 72. Native player for the default server

- Resolve Vidy's encrypted sources in the renderer and play the HLS stream with
  `hls.js` instead of embedding its iframe.
- Add Vela-owned play/pause, seek, volume, speed, quality, fullscreen, and
  subtitle controls.
- Load Arabic-friendly external tracks from the public OpenSubtitles v3 addon;
  `subtitleLanguage` and `subtitleSize` now affect playback.
- The Electron shell supplies the provider referer only while the player is
  open; other shells keep the embedded player.

**Files:** `src/lib/playback/vidy*.ts`, `src/lib/playback/subtitles.ts`,
`src/features/title/native-player.tsx`, `electron/streams.ts`

---

## Suggested delivery order

### Phase 1 — Quick wins (single day)

- [x] Fix `srcset` descriptors.
- [x] Fix clear-cache behavior and toast.
- [x] Swap the sidebar gear icon.
- [x] Show `Ctrl` instead of `⌘` on Windows.
- [x] Raise `--text-faint` contrast.
- [x] Fix search/card accessible names.
- [x] Add `fullscreen` to the trailer `allow` list.
- [x] Hide or label planned settings rows.
- [x] Replace route error element with a real error page.
- [x] Persist sidebar state from every toggle path.
- [x] Set document title and `lang`.
- [x] Deep-link banners to Settings → Connections.

### Phase 2 — Remove dead ends

- [x] Sample-title routing (P0 #1).
- [x] Library + watchlist + progress vertical slice (P0 #4, P1 #16–18).
- [x] Profile menu (P0 #3).
- [x] Jellyfin connect or remove (P0 #5).
- [x] Placeholder route cleanup (P0 #6).
- [x] No-op settings cleanup (P0 #8–11).

### Phase 3 — Playback and discovery

- [x] Episode playback and season selection (P0 #7).
- [x] Player loading/error/fallback (P0 #15).
- [x] Language query keys (P0 #13).
- [x] Browse filters and correct “See all” (P1 #20–21).
- [x] People search or remove the promise (P1 #19).

### Phase 4 — Accessibility and polish

- [x] Remaining P3 items.
- [x] P4 visual/copy polish.
- [x] P2 loading/error/empty states.
- [x] P5 performance and maintenance.

---

## Notes

- Lighthouse SEO failures (`robots.txt`) only matter if the browser preview is meant to be indexed. Ignore for the desktop app.
- The existing test suite is healthy; these are UX gaps, not failing tests.
- No files were changed during the audit.

## Definition of done for this plan

- Every visible control either works or is clearly marked unavailable.
- No user-visible route ends in an indefinite loading skeleton.
- All playback settings have an observable effect.
- Library, My List, Continue, and profiles work end to end.
- Accessibility issues from Lighthouse are resolved.
- New behavior is covered by at least one regression test per flow.
