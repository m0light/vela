# Anime Section — Design

**Date:** 2026-12-07
**Status:** Draft for approval
**Scope:** A new Anime discovery section backed by AniList, mapped onto the existing TMDB title pages.

## 1. Intent

Add a first-class Anime section to CeeMax. AniList supplies anime-native discovery data — popularity, scores, trending, seasonal rankings, formats and filters. Every anime that can be matched to TMDB opens the normal title page, so playback, the library, watch progress, subtitles and availability keep working through the existing app.

This is the chosen "option one": AniList is the discovery and sorting layer; TMDB remains the canonical title and watch layer.

## 2. Why

TMDB can approximate anime with `with_genres=16&with_origin_country=JP`, but it has no anime-specific ranking, seasonal chart, format taxonomy (TV / OVA / ONA / Special) or AniList-style score. AniList's public GraphQL API is keyless, CORS-enabled, and already carries the popularity and ranking data the section needs.

MyAnimeList's API requires a client ID and OAuth for user lists; AniDB's API is the most awkward and needs registration. AniList is the only source that gives the requested data with no account and no backend.

## 3. Goals

1. A new `/anime` route and a primary-nav "Anime" item next to Movies and Series.
2. Server-side sorts from AniList: most popular, top rated, trending, newest, most favourited.
3. Filters: format, airing status, season + year, genre, and title search.
4. A "This season" shortcut that jumps to the current anime season.
5. A "Popular anime" rail on the Home page.
6. Every mapped anime card opens `/title/{movie|tv}/{tmdbId}` and behaves like any other title.
7. AniList posters, scores and formats are shown honestly, including an "AniList" rating label.
8. Unmapped anime are never broken links: they open a details dialog with an option to view the entry on AniList.
9. Works in the browser preview, Electron and the mobile WebView.
10. English and Arabic UI copy; RTL layout stays correct.
11. Colocated tests and a passing `pnpm check`.

## 4. Non-goals

- AniList / MyAnimeList accounts, personal lists, user scores or progress sync.
- Airing-schedule calendar, reminders or notifications.
- Replacing TMDB metadata on the title page with AniList metadata.
- Adult / hentai content. Every request sends `isAdult: false`.
- MyAnimeList and AniDB integrations.
- A database schema migration.
- A manual "fix the match" UI for wrong TMDB mappings.
- Anime-specific playback sources or a new provider.
- Offline-first anime browsing beyond normal metadata caching.

## 5. Anti-goals

- A card that navigates to a guessed or unverified TMDB id.
- Home or the rest of browse failing because AniList is down or rate-limited.
- Arbitrary remote image hosts entering `Artwork`.
- Sending or storing credentials for AniList — there are none.
- Labelling an AniList score as TMDB or IMDb.
- Making the title page depend on AniList being reachable.

## 6. Constraints

- React 19 + Vite + Electron + Capacitor; renderer and feature code stay behind the `Platform` boundary.
- TypeScript is strict: `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`.
- AniList GraphQL is POST-only at `https://graphql.anilist.co`. A preflight from `app://vela` was verified: `204`, `Access-Control-Allow-Origin: *`, POST + `Content-Type` allowed.
- AniList's published limit is 90 requests per minute. One browse page is one request; mapping fallbacks are capped.
- The desktop and mobile CSP already allow `https:` in `connect-src` and `img-src`; no CSP change is needed.
- AniList has no Arabic metadata. The interface stays Arabic, but anime titles and descriptions are English or romaji.
- On mobile the renderer's `fetch` is the global native bridge; AniList POSTs travel through it like TMDB requests. The host must be exempt from provider header rewriting (`EXEMPT_HOSTS`).
- Metadata caching uses the existing repository `metadataCache` through `src/lib/api/tmdb/cache.ts`. No SQL migration.
- All user-facing copy goes in `strings.en.ts` and `strings.ar.ts`.
- Images must stay on an allowlist; AniList's CDN is `https://s4.anilist.co/`.
- The bundled ID map is generated from the community `Fribb/anime-lists` dataset. It is factual ID data, not artwork or text.

## 7. Approaches considered

### A. Bundled AniList → TMDB map + TMDB search fallback (chosen)

Generate a compact `{ anilistId: [mediaType, tmdbId] }` JSON from `anime-list-mini.json` (~8.3k mapped ids, ~177 KB minified) and ship it with the renderer. Unknown ids fall back to a cached TMDB title search.

- Fast: one map lookup per card, no extra network for known titles.
- Accurate: tested against AniList's top 50 popular, top-rated, trending and favourites lists; 50/50, 46/50, 48/50 and 50/50 mapped.
- Deterministic and testable offline.
- Cost: a generated data file and a small regeneration script. New anime are covered by the search fallback until the next regeneration.

### B. TMDB title search only

Search TMDB for every AniList item with its English/romaji titles, year and type.

- No third-party dataset.
- Less accurate for titles whose TMDB name differs, for multiple seasons grouped into one TMDB show, and for specials.
- One (or two) TMDB requests per anime, repeated as lists change; slower first paint.

### C. Runtime fetch of the full Fribb dataset

Download the ~6 MB `anime-list-mini.json` at runtime and cache it.

- Always current.
- A large first request; the browser preview persists its database in `localStorage`, which can exceed quota; runtime dependence on GitHub raw availability.

**Why A:** it keeps the section fast and reliable, avoids a 6 MB first load, and its map is small enough to test deterministically. The search fallback covers the gaps that matter until the map is regenerated.

## 8. Architecture

### 8.1 New and changed files

| File | Purpose |
| --- | --- |
| `src/lib/api/anilist/types.ts` | Raw GraphQL and domain types |
| `src/lib/api/anilist/client.ts` | POST transport, cache, error mapping |
| `src/lib/api/anilist/queries.ts` | GraphQL documents and query variables |
| `src/lib/api/anilist/mappers.ts` | Raw media → `AnimeSummary` / `MediaSummary` |
| `src/lib/api/anilist/season.ts` | Current-season / year calculation |
| `src/lib/api/anilist/tmdb-map.ts` | Bundled map lookup + TMDB search fallback |
| `src/features/anime/use-anime.ts` | React Query hooks for the screen and Home rail |
| `src/features/anime/anime-filters.ts` | URL state read/write and query building |
| `src/features/anime/anime-screen.tsx` | Browse screen |
| `src/features/anime/anime-grid.tsx` | Mixed mapped / unmapped grid |
| `src/features/anime/anime-info-dialog.tsx` | Details for unmapped entries |
| `src/routes/anime.tsx` | Route entry |
| `src/data/anime-tmdb-map.json` | Generated ID map |
| `scripts/build-anime-map.mjs` | Regeneration script |
| `src/lib/types.ts` | Optional AniList fields on `MediaSummary` |
| `src/components/media/artwork.tsx` | Allow the AniList CDN |
| `src/lib/api/tmdb/images.ts` | `artworkUrl` / `artworkSrcSet` helpers |
| `src/components/media/rating.ts` | AniList score + label |
| `src/components/media/media-card.tsx` | Anime format label, skip IMDb fetch for AniList cards |
| `src/components/layout/navigation.ts` | Anime nav item |
| `src/components/layout/command-palette.tsx` | "Go to Anime" action |
| `src/App.tsx` | Lazy `/anime` route |
| `src/routes/home.tsx` | Anime Home rail |
| `src/lib/settings/schema.ts` | Anime in `START_PAGES` |
| `src/lib/security/provider-policy.ts` | `anilist.co` external-link allowlist |
| `src/lib/platform/native/http.ts` | `anilist.co` exempt from provider header rewriting |
| `src/lib/api/query-keys.ts` | Anime query keys |
| `src/lib/i18n/strings.en.ts`, `strings.ar.ts` | New copy |
| `src/test/msw.ts` | Quiet default AniList handler |
| `package.json` | `anime:map` script |

### 8.2 Data flow

```
AnimeScreen
  └─ useAnimeInfinite(filters)
       └─ getAnimePage()                  // AniList GraphQL, cached 30 min
            └─ mapAnimeCards(items)
                 ├─ bundled map lookup    // sync, 8.3k ids
                 ├─ TMDB search fallback  // only when unmatched + key present, cached 24 h / 30 d
                 └─ dedupe by TMDB id
                      └─ AnimeCardItem { anime, match?, media? }
                           ├─ match   → MediaCard (existing)
                           └─ no match → AnimeFallbackCard + AnimeInfoDialog

HomePage
  └─ useAnimeRail()                       // popular page, bundled map only
       └─ HomeRail { title: "Popular anime", items: MediaSummary[] }
```

### 8.3 AniList client

`src/lib/api/anilist/client.ts`:

```ts
interface AniListRequestOptions {
  signal?: AbortSignal;
  cacheTtlMs?: number;
  /** Stable cache key, e.g. "anime:list:popular:1". */
  cacheKey: string;
}

async function anilistQuery<T>(
  query: string,
  variables: Record<string, unknown>,
  options: AniListRequestOptions,
): Promise<T>;
```

- POST `{ query, variables }` with `Content-Type: application/json` and `Accept: application/json`.
- Read the metadata cache first (`readCached` / `writeCached` from `@/lib/api/tmdb/cache`) with an `anilist:` key prefix and default 30-minute TTL.
- Reject GraphQL `errors` with an `AppError('server')`; HTTP `429` → `rate_limited`, `5xx` → `upstream`, network failures → `network`.
- Only relative-safe, typed variables leave the client; the query strings are authored in the client module.
- No credentials, no headers that could leak into logs.

### 8.4 Queries and filters

One page query fetches Godot-independent fields:

```graphql
query AnimePage(
  $page: Int
  $perPage: Int
  $sort: [MediaSort]
  $format: [MediaFormat]
  $status: [MediaStatus]
  $season: MediaSeason
  $seasonYear: Int
  $genre: String
  $search: String
) {
  Page(page: $page, perPage: $perPage) {
    pageInfo { currentPage lastPage hasNextPage total perPage }
    media(
      type: ANIME
      sort: $sort
      format_in: $format
      status_in: $status
      season: $season
      seasonYear: $seasonYear
      genre: $genre
      search: $search
      isAdult: false
    ) {
      id
      idMal
      title { romaji english native }
      description(asHtml: false)
      coverImage { extraLarge large color }
      bannerImage
      season
      seasonYear
      format
      status
      episodes
      duration
      averageScore
      meanScore
      popularity
      favourites
      genres
      isAdult
      startDate { year month day }
      studios(isMain: true) { nodes { name } }
    }
  }
}
```

- `perPage: 30`, `page` from the infinite query.
- Sort mapping:
  - Popular → `[POPULARITY_DESC]`
  - Top rated → `[SCORE_DESC]`
  - Trending → `[TRENDING_DESC]`
  - Newest → `[START_DATE_DESC]`
  - Most favourited → `[FAVOURITES_DESC]`
- Formats: `TV`, `TV_SHORT`, `MOVIE`, `SPECIAL`, `OVA`, `ONA`, `MUSIC`.
- Statuses: `RELEASING`, `FINISHED`, `NOT_YET_RELEASED`, `CANCELLED`, `HIATUS`.
- Seasons: `WINTER`, `SPRING`, `SUMMER`, `FALL`.
- Genres come from a fixed constant list (AniList's genre list minus `Hentai`). The list is stable and avoids an extra request.
- `seasonYear` is derived from the selected season/year; the UI offers a season select and a year select (current + 1 down to 1990, plus "Any").
- `getAnimeById(id)` is available for a future detail view but is not used by v1.

Season helper:

- Jan–Mar → `WINTER`, Apr–Jun → `SPRING`, Jul–Sep → `SUMMER`, Oct–Dec → `FALL`.
- `currentAnimeSeason(now)` returns `{ season, year }` and is unit tested.

### 8.5 TMDB mapping

#### Generated map

- Script: `scripts/build-anime-map.mjs`.
- Script command: `pnpm anime:map`.
- Source: `https://raw.githubusercontent.com/Fribb/anime-lists/master/anime-list-mini.json`.
- Keep entries with a numeric `anilist_id` and a valid `themoviedb_id`.
- TMDB movie ids may be an array; take the first entry. TV ids are scalar.
- Prefer the movie id when present, otherwise the TV id.
- Output shape, minified, sorted by numeric id:

```json
{ "154587": ["tv", 209867], "5114": ["tv", 31911] }
```

- The script accepts `--source <path>` so it can be regenerated without network.
- It prints the source URL, entry count, mapped count and output bytes.
- The data file is imported lazily by `tmdb-map.ts` (dynamic import), so it does not load on every route.

#### Runtime lookup

`src/lib/api/anilist/tmdb-map.ts`:

```ts
export interface AnimeTmdbMatch {
  mediaType: 'movie' | 'tv';
  tmdbId: number;
}

export async function resolveAnimeMatch(
  anime: AnimeSummary,
  options: { allowSearch: boolean; signal?: AbortSignal },
): Promise<AnimeTmdbMatch | null>;
```

- Load the JSON once with a module-level promise and build an in-memory `Map<number, AnimeTmdbMatch>`.
- Return the bundled match immediately when present.
- If absent and `allowSearch` is true, run the TMDB fallback:
  - Query `/search/tv` and `/search/movie` with `query = english ?? romaji`, `include_adult=false`.
  - Keep candidates with `original_language === 'ja'`, `genre_ids` containing `16` (Animation), and a year within ±1 of `seasonYear` when both years exist.
  - Score candidates with `fuzzyScore` on the candidate `name`/`title` and `original_name`/`original_title`, plus a small year bonus and a popularity tie-break.
  - Accept only a score above a calibrated threshold; otherwise return `null`.
  - Cache positive matches for 30 days and negative results for 24 hours under `anilist:match:{id}`.
  - Cap fallback searches at 6 per page and run them sequentially.
  - Never run the fallback when no TMDB credential is configured; do not cache the "no key" result.
- A failed fallback is silent: the card becomes an AniList-only card.
- Deduplicate mapped cards by `${mediaType}:${tmdbId}`. Within a single AniList page, keep the higher-`popularity` entry before rendering. Across loaded pages, the first occurrence wins, so a card already on screen never changes title, poster or score while the user scrolls; a multi-season show keeps the AniList season that appeared first in the chosen sort.

### 8.6 MediaSummary bridge

Extend `MediaSummary` with optional fields:

```ts
/** AniList id when the card came from the anime section. */
anilistId?: number;
/** AniList 0–100 average score. */
anilistScore?: number | null;
/** AniList format label (TV, MOVIE, OVA, ONA, SPECIAL, …). */
animeFormat?: string | null;
```

`toMediaSummary(anime, match)`:

- `id` / `mediaType` from the match.
- `title`: English title, else romaji, else native.
- `overview`: `description` with tags/entities stripped and whitespace normalized.
- `posterPath`: AniList `coverImage.extraLarge` (absolute URL).
- `backdropPath`: `bannerImage` (absolute URL).
- `year`: `seasonYear` as a string.
- `voteAverage`: `averageScore / 10`; `voteCount`: `0`.
- `popularity`: AniList popularity.
- `genreIds`: `[]` (TMDB genre ids are not known without an extra request).
- `adult`: `false` (the query never returns adult entries).
- `anilistId`, `anilistScore`, `animeFormat` as above.

#### Artwork

- Add `artworkUrl(path, size)` and `artworkSrcSet(path, sizes)` to `src/lib/api/tmdb/images.ts`.
- If `path` is an absolute `https://s4.anilist.co/…` URL, return it as-is and skip `srcset`/`sizes`.
- Otherwise use the existing TMDB `imageUrl` / `imageSrcSet` behaviour.
- Any other absolute URL is rejected and renders the fallback.
- `Artwork` uses the new helpers, so the library snapshot (`LibraryItem.posterPath`) can keep the absolute AniList cover and My List still renders it. No SQL migration is needed.

#### Ratings and labels

- Add `'anilist'` to `DisplayRating.source`.
- `displayRating` checks a positive `anilistScore` first and labels it `strings.title.anilist` ("AniList").
- `MediaCard` skips the IMDb lookup when `anilistScore` is present, avoiding a redundant request.
- The card's back and metadata line use `animeFormat` when present (`anime.formats.*`), otherwise Movie / TV show.
- The title page is unchanged and continues to show TMDB/IMDb data.

### 8.7 UI

#### Route and navigation

- `src/routes/anime.tsx` renders `AnimeScreen`.
- `App.tsx` adds `const AnimePage = lazy(() => import('@/routes/anime'));` and `{ path: 'anime', element: route(<AnimePage />) }`.
- `primaryNav()` adds `{ to: '/anime', label: strings.nav.anime, icon: Sparkles }` between Series and Library.
- `START_PAGES` adds `['/anime', 'Anime']`.
- The command palette action list adds "Go to Anime" with keywords `anime`.
- The dock nav indicator already measures the active link; no layout change beyond one more item.

#### Anime screen

Layout follows the existing browse language:

- `PageHeader` with title, description, and a "This season" button.
- A filter bar under the header:
  - Search input (debounced 300 ms; label from `strings.anime.search`).
  - Sort `FilterSelect`.
  - Format `FilterSelect`.
  - Status `FilterSelect`.
  - Season and year `FilterSelect`s.
  - Genre `FilterSelect`.
  - A "Clear" button when anything is active.
- A results bar with the result count and the active source label ("AniList").
- `AnimeGrid` with the same responsive columns as `MediaGrid`.
- Loading skeleton (existing `Skeleton` variants), empty state, error banner with retry, and a load-more sentinel using `useInfiniteScroll`.
- A small footer line: "Anime data by AniList." (localized).
- No-key state: `/anime` is gated. Without a TMDB credential it shows the standard limited-mode banner plus an add-key empty state (`anime.keyRequiredTitle` / `anime.keyRequiredBody`, button reusing `strings.home.addKey`) and does not fetch AniList. A mapped card would otherwise open a title page that cannot load. The Anime nav item stays visible, matching the rest of the app.

URL state lives in `anime-filters.ts`:

```ts
interface AnimeState {
  sort: AnimeSort;          // POPULARITY_DESC default
  format?: AnimeFormat;
  status?: AnimeStatus;
  season?: AnimeSeason;
  year?: number;
  genre?: string;
  q?: string;
}
```

- Read/write with `useSearchParams({ replace: true })`.
- Changing a filter scrolls the result grid into view, matching `BrowseScreen`.
- The "This season" shortcut sets the current season + year and `TRENDING_DESC`, then clears other structural filters.

Infinite query:

- `useInfiniteQuery` with `initialPageParam: 1` and `getNextPageParam: pageInfo.hasNextPage ? currentPage + 1 : undefined`.
- `staleTime: 30 * 60_000`, `gcTime: 24 * 60 * 60_000`.
- Query key: `['anime', 'list', filters, hasTmdbKey]`.
- The hook maps each page after fetching it, using `resolveAnimeMatch` with `allowSearch: hasTmdbKey`.
- The screen flattens pages, dedupes, and renders.

Card behaviour:

- Mapped: `MediaCard` with AniList artwork, AniList score, anime format label, and normal quick-look/library interactions.
- Unmapped: `AnimeFallbackCard` with the same poster geometry and title treatment, an "AniList only" badge, and no library button. Clicking opens `AnimeInfoDialog`.
- Progress bars: the screen reuses `useProgressList()` keyed by the mapped TMDB id, so continuing an anime shows the same progress on the card.
- Watched/hidden filters are out of scope for v1; progress is display-only.

`AnimeInfoDialog`:

- Radix Dialog, existing overlay/modal tokens, `useBackHandler` while open.
- Shows cover, English/romaji/native title, format, status, season/year, episodes, AniList score, popularity, genres, and description.
- Primary action: "Open on AniList" via `platform.openExternal('https://anilist.co/anime/{id}')`.
- Secondary action: close.
- No TMDB link because there is no verified match.

#### Home rail

- `useAnimeRail()` fetches page 1 of popular anime with `perPage: 24`, maps with `allowSearch: false`, dedupes and slices to 12.
- Disabled when no TMDB key or when the home catalog is in limited mode.
- Returns an empty array on error; the rail is hidden, never an error banner.
- `HomePage` appends it to the generic rails before `dedupeRails`, so a title already in Trending/Continue/etc. is not repeated.
- Title: `strings.home.popularAnime`; "See all" target `/anime`.

#### RTL / Arabic

- All controls use logical properties (`start`/`end`), so the layout mirrors automatically.
- Anime titles are wrapped with `dir="auto"` where they are standalone headings.
- AniList has no Arabic titles/descriptions; the screen notes this only through the normal metadata-language setting. The title page still provides Arabic TMDB metadata once opened.

### 8.8 i18n

Add to both dictionaries:

- `nav.anime`
- `home.popularAnime`
- `title.anilist`
- `anime.title`, `anime.description`, `anime.attribution`
- `anime.search`, `anime.searchPlaceholder`
- `anime.sorts.*` (popular, topRated, trending, newest, favourites)
- `anime.filters.format`, `status`, `season`, `year`, `genre`, `any`, `clear`
- `anime.formats.*` (tv, tvShort, movie, special, ova, ona, music)
- `anime.statuses.*` (airing, finished, upcoming, cancelled, hiatus)
- `anime.seasons.*` (winter, spring, summer, fall)
- `anime.thisSeason`, `anime.results`, `anime.empty`, `anime.errorTitle`, `anime.errorBody`, `anime.loadMoreFailed`
- `anime.keyRequiredTitle`, `anime.keyRequiredBody` (the add-key button reuses `home.addKey`)
- `anime.notLinked`, `anime.notLinkedBody`, `anime.openOnAniList`, `anime.score`, `anime.popularity`, `anime.episodes`
- `anime.infoTitle` (dialog aria-label)
- `shortcuts.goAnime`
- Settings attribution appended with "Anime data by AniList."

`{placeholders}` must be preserved; `stringsAr` is typed against `Strings`.

### 8.9 Security and platform

- Add `https://anilist.co/` (and `www.`) to `PLATFORM_EXTERNAL_ALLOW`; every platform adapter already validates `openExternal` through `assertSafeExternalUrl`.
- Allow only `https://s4.anilist.co/` absolute artwork in `artworkUrl`. Other absolute URLs fall back.
- No CSP change: `connect-src 'self' https: http:` and `img-src 'self' data: blob: https: http:` already cover the AniList API and CDN.
- No new `Platform` capability: AniList uses the renderer's normal `fetch`. On mobile that `fetch` is the global `createNativeFetch` bridge installed by `createNativePlatform`, exactly like TMDB.
- Add `anilist.co` to `EXEMPT_HOSTS` in `src/lib/platform/native/http.ts`, so an active provider's Referer/Origin rule is never attached to an AniList request. The bridge already supports a JSON string body and a text/JSON response; its 45 s timeout is adequate.
- Mobile does not rely on CORS or a preflight; the native bridge answers without them. The desktop and browser preview still use the verified `*` CORS path. Verify on Android with `pnpm mobile:android` when a device is available.
- No AniList data is logged. The client logs nothing.

### 8.10 Caching and freshness

| Data | Cache | TTL |
| --- | --- | --- |
| AniList browse pages | metadata cache key `anilist:list:{...}` | 30 min |
| AniList search pages | metadata cache `anilist:search:{...}` | 30 min |
| Bundled TMDB map | renderer bundle | build-time |
| Positive TMDB fallback match | metadata cache `anilist:match:{id}` | 30 days |
| Negative TMDB fallback match | metadata cache `anilist:match:{id}` | 24 h |
| React Query browse data | query cache | 30 min stale, 24 h gc |
| Home anime rail | same query cache | 30 min stale |

- `clearCachedMetadata()` clears AniList keys as part of the existing metadata cache; no separate button.
- A missing TMDB key gates `/anime` (see §8.7) and disables fallback search; the bundled map still works when a key is present.

### 8.11 Error handling

- AniList transport failures use existing `AppError` codes: `network`, `rate_limited`, `upstream`, `server`.
- The screen shows a localized banner with `strings.anime.errorTitle` / `errorBody` and a Retry button.
- Infinite-page failures show `strings.anime.loadMoreFailed` and a retry action, leaving loaded cards in place.
- The Home rail hides itself on error. It never turns the Home page into an error state.
- Mapping fallback errors are swallowed and produce an AniList-only card.
- `AnimeInfoDialog` has no network dependency; it uses the data already on the card.

### 8.12 Testing

New or changed tests:

- `src/lib/api/anilist/client.test.ts`: POST body, cache hit/miss, `429`, `5xx`, network, GraphQL error.
- `src/lib/api/anilist/queries.test.ts`: sort/filter variables, `isAdult: false`, season/year.
- `src/lib/api/anilist/mappers.test.ts`: title fallback, HTML stripping, score conversion, absolute cover, format.
- `src/lib/api/anilist/season.test.ts`: boundaries for all four seasons and year rollover.
- `src/lib/api/anilist/tmdb-map.test.ts`: bundled known id, unknown id with no key, fallback search success/negative cache, no search without key, dedupe.
- `src/lib/api/tmdb/images.test.ts`: AniList URL allowed, other absolute URLs rejected.
- `src/lib/platform/native/http.test.ts`: `graphql.anilist.co` is exempt from provider header rewriting; a JSON POST body still travels over the bridge.
- `src/components/media/rating.test.ts`: AniList score precedence and label.
- `src/components/media/media-card.test.tsx` (if present): anime format label and skipped IMDb lookup.
- `src/features/anime/anime-screen.test.tsx`: header, filters update URL, mapped card link, unmapped dialog, no-key gate, error/retry, infinite load.
- `src/features/anime/anime-info-dialog.test.tsx`: content, external link, back handler.
- `src/routes/home.test.tsx`: anime rail appears with a key and is deduped; hidden without a key.
- `src/test/msw.ts`: default AniList POST handler returning an empty `Page`, so existing app tests never reach the real API.
- Update any navigation tests that assert the number of primary nav items.

Verification:

- `pnpm check` (typecheck, Electron typecheck, ESLint, Vitest).
- `pnpm format:check`.
- Manual: `pnpm dev:web` → `/anime`, sort/filter/search, click a mapped card, check the title page and library toggle; check an unmapped card's dialog; check `/` rail; check Arabic UI and RTL.
- Manual desktop: `pnpm dev:desktop` → same flow; confirm the external AniList link opens in the browser.
- Manual mobile if available: `pnpm mobile:android` → open Anime, fetch AniList, open a title.

### 8.13 Performance

- One AniList request per page; 30 items per page.
- `description(asHtml: false)` keeps payloads modest; long descriptions are clamped by the card.
- Bundled map is a lazy dynamic import, so non-anime routes do not pay for it.
- Fallback searches are capped at 6 per page and run sequentially; most pages need none.
- The grid uses the existing CSS grid and infinite-scroll sentinel. Virtualization is unnecessary at 30-item pages; revisit if pages grow beyond ~120 cards.

### 8.14 Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| AniList rate-limits or changes its schema | One request per page; cached; clear error state; query fields are centralized in `queries.ts`. |
| AniList is down | The section shows a retry banner; Home rail hides; no other route depends on it. |
| Bundled map is stale for new anime | TMDB search fallback; regenerate with `pnpm anime:map`; negative cache expires in 24 h. |
| Wrong TMDB match in the dataset | Cards open a real title page; no fabricated ids. A future "report match" flow is out of scope. |
| Multiple AniList seasons map to one TMDB show | Deduplicate by TMDB id in the grid. |
| AniList CDN hotlinking changes | `artworkUrl` rejects unknown hosts and falls back; update the allowlist if the CDN moves. |
| Arabic users see English anime titles | Accepted tradeoff; title pages use TMDB's Arabic metadata. |
| 177 KB data file grows | Script prints the output size; the map is trimmed to mapped ids only. |
| Third-party dataset licensing | ID facts only; attribution added in Settings and the script header. |

## 9. Decisions made in conversation

- Data source: **AniList**.
- Behaviour: **option one** — discovery in AniList, playback and title pages in TMDB.
- Mapping: **approach A** — bundled map + TMDB search fallback.
- Scope: dedicated Anime tab plus a Home rail.
- Adult content: excluded with `isAdult: false`.
- Accounts, personal lists and Airing schedule: out of scope.
- Cross-page duplicates: the first card on screen wins; within one page the higher-popularity entry wins.
- Mobile: AniList goes through the existing native `fetch` bridge; `anilist.co` is added to `EXEMPT_HOSTS` so provider headers never attach.
- No key: `/anime` is gated with the limited banner and an add-key state instead of showing cards that cannot open.

## 10. Left to the builder

- Exact GraphQL query formatting and variable naming.
- Calibration of the TMDB fallback score threshold against fixtures.
- Filter-bar breakpoints and the precise placement of the "This season" button.
- Whether the Anime screen shows a small AniList logo/attribution line or plain text.
- The exact test fixtures for AniList pages.
- The Home rail's position among the generic rails.
- The script's `--source` flag syntax and logging format.
- Whether the unmapped dialog also offers a "Search TMDB" action (not required for v1).

## 11. Acceptance criteria

1. `/anime` is reachable from the dock, the command palette and the start-page setting.
2. Sort, format, status, season/year, genre and search produce the expected AniList queries and update the URL.
3. A mapped popular anime opens `/title/{movie|tv}/{tmdbId}`; the title page loads, the library toggle works, and playback/resume is unchanged.
4. AniList posters render in the grid, the Home rail and My List after adding an anime.
5. AniList scores are labelled "AniList", not "TMDB" or "IMDb".
6. An unmapped anime opens the info dialog and never navigates to a bogus title.
7. The Home rail appears only with a TMDB key and is deduped against the other rails.
8. AniList failure shows a retry state on `/anime` and leaves Home healthy.
9. Arabic copy exists for every new key; RTL layout is correct.
10. No new CSP host for connect/img; only `anilist.co` is added to the external-link allowlist.
11. Without a TMDB key, `/anime` shows the add-key state and makes no AniList request.
12. On Android, the AniList POST travels through the native bridge without provider headers.
13. `pnpm check` and `pnpm format:check` pass.
