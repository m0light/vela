# Anime Section Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an AniList-backed Anime section whose mapped titles open the existing TMDB title pages.

**Architecture:** AniList supplies anime discovery (sorts, filters, posters, scores). A bundled `AniList ID → TMDB ID` map plus a cached TMDB search fallback bridges each anime to a normal `/title/{movie|tv}/{id}` page, so playback, the library, progress and subtitles stay TMDB-keyed and untouched.

**Tech Stack:** React 19, Vite, React Query, React Router, Tailwind v4 tokens, MSW/Vitest, Electron/Capacitor platform adapters, AniList GraphQL, TMDB.

**Spec:** `docs/superpowers/specs/2026-12-07-anime-section-design.md`

## Global Constraints

- The workspace has no `.git` directory today. If the executor works in a git repository, commit after each task with the message in the task. Otherwise skip the commit steps and keep the task boundaries.
- Every new user-facing string goes in both `src/lib/i18n/strings.en.ts` and `src/lib/i18n/strings.ar.ts`; `stringsAr` is typed against `Strings`, and `{placeholders}` must be preserved.
- AniList requests always send `isAdult: false`; no account, personal list or hentai support.
- AniList title language is English → romaji → native → `Anime #{id}`. Arabic UI copy is separate; AniList has no Arabic metadata.
- The metadata cache is `Repository['metadataCache']` through `src/lib/api/tmdb/cache.ts`. No SQL migration.
- Use `AppError` codes for failures; never surface raw error messages.
- Absolute artwork is allowed only from `https://s4.anilist.co/`; other absolute URLs render the fallback.
- External links are allowed only through `PLATFORM_EXTERNAL_ALLOW`; add `https://anilist.co/` there.
- On mobile, `graphql.anilist.co` must be in `EXEMPT_HOSTS` so provider Referer/Origin headers never attach.
- AniList query cache TTL is 30 minutes; TMDB fallback matches 30 days positive / 24 hours negative.
- Keep the existing `MediaCard`, `Artwork`, `PageHeader`, `FilterSelect`, `Dialog`, `useInfiniteScroll` patterns. No new design tokens.
- TypeScript is strict: `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`; optional props that can hold `undefined` are written `prop?: T | undefined`.
- AniList data is fetched with the renderer's normal `fetch`; on mobile that is the existing native bridge.

## Review Focus

These are the inputs and failure modes the spec implies but no single task's happy-path test covers. Each line gets a test in the owning task.

1. **AniList returns an entry with every title field null.** The card must render `Anime #{id}`, not crash or show "undefined" — Task 2 mapper test.
2. **TMDB search returns a same-name live-action or wrong-year title.** The fallback must reject non-Japanese/non-animation candidates instead of linking the anime to the wrong film — Task 3 fallback test.
3. **AniList is offline or rate-limited while Home and Browse are open.** `/anime` shows a retry state; the Home anime rail disappears; no other route breaks — Task 9 error test and Task 11 home test.
4. **An AniList cover URL is missing or an absolute non-AniList URL appears.** `Artwork` shows initials and never requests an arbitrary host — Task 4 artwork test.
5. **A user with no TMDB key opens `/anime`.** The add-key state renders and no AniList request is made — Task 9 no-key test.

---

### Task 1: AniList transport and season helper

**Files:**
- Create: `src/lib/api/anilist/types.ts`
- Create: `src/lib/api/anilist/client.ts`
- Create: `src/lib/api/anilist/season.ts`
- Create: `src/lib/api/anilist/client.test.ts`
- Create: `src/lib/api/anilist/season.test.ts`
- Modify: `src/test/msw.ts`

**Interfaces:**
- Consumes: `AppError` from `@/lib/errors`; `readCached`/`writeCached` from `@/lib/api/tmdb/cache`.
- Produces: the domain types below, `anilistQuery<T>()`, and `currentAnimeSeason()`.

```ts
export type AnimeFormat = 'TV' | 'TV_SHORT' | 'MOVIE' | 'SPECIAL' | 'OVA' | 'ONA' | 'MUSIC';
export type AnimeStatus = 'FINISHED' | 'RELEASING' | 'NOT_YET_RELEASED' | 'CANCELLED' | 'HIATUS';
export type AnimeSeason = 'WINTER' | 'SPRING' | 'SUMMER' | 'FALL';
export type AnimeSort =
  | 'POPULARITY_DESC'
  | 'SCORE_DESC'
  | 'TRENDING_DESC'
  | 'START_DATE_DESC'
  | 'FAVOURITES_DESC';

export interface AniListTitle {
  romaji: string | null;
  english: string | null;
  native: string | null;
}

export interface AniListDate {
  year: number | null;
  month: number | null;
  day: number | null;
}

export interface AniListMedia {
  id: number;
  idMal: number | null;
  title: AniListTitle;
  description: string | null;
  coverImage: { extraLarge: string | null; large: string | null; color: string | null };
  bannerImage: string | null;
  season: AnimeSeason | null;
  seasonYear: number | null;
  format: AnimeFormat | null;
  status: AnimeStatus | null;
  episodes: number | null;
  duration: number | null;
  averageScore: number | null;
  meanScore: number | null;
  popularity: number | null;
  favourites: number | null;
  genres: string[] | null;
  isAdult: boolean | null;
  startDate: AniListDate | null;
  studios: { nodes: { name: string }[] } | null;
}

export interface AnimeSummary {
  id: number;
  idMal: number | null;
  title: AniListTitle;
  description: string | null;
  coverImage: { extraLarge: string | null; large: string | null; color: string | null };
  bannerImage: string | null;
  season: AnimeSeason | null;
  seasonYear: number | null;
  format: AnimeFormat | null;
  status: AnimeStatus | null;
  episodes: number | null;
  duration: number | null;
  averageScore: number | null;
  meanScore: number | null;
  popularity: number;
  favourites: number;
  genres: string[];
  isAdult: boolean;
  startDate: AniListDate | null;
  studios: string[];
}

export interface AnimePageInfo {
  currentPage: number;
  lastPage: number;
  hasNextPage: boolean;
  total: number;
  perPage: number;
}

export interface AnimeTmdbMatch {
  mediaType: 'movie' | 'tv';
  tmdbId: number;
}

export interface AnimeFilters {
  sort: AnimeSort;
  format?: AnimeFormat | undefined;
  status?: AnimeStatus | undefined;
  season?: AnimeSeason | undefined;
  year?: number | undefined;
  genre?: string | undefined;
  search?: string | undefined;
}

export interface AnimePageQuery extends AnimeFilters {
  page: number;
  perPage: number;
}

export interface AnimePageResult {
  pageInfo: AnimePageInfo;
  items: AnimeSummary[];
}

export interface AniListRequestOptions {
  cacheKey: string;
  cacheTtlMs?: number;
  signal?: AbortSignal;
}

export async function anilistQuery<T>(
  query: string,
  variables: Record<string, unknown>,
  options: AniListRequestOptions,
): Promise<T>;

export function currentAnimeSeason(now?: Date): { season: AnimeSeason; year: number };
```

- [ ] **Step 1: Write the failing transport test**

Create `src/lib/api/anilist/client.test.ts`:

```ts
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';
import { configureMetadataCache } from '@/lib/api/tmdb/cache';
import { MemoryRepository } from '@/lib/db/memory';
import { server } from '@/test/msw';
import { anilistQuery } from './client';

const ENDPOINT = 'https://graphql.anilist.co';

afterEach(() => {
  configureMetadataCache(null);
});

describe('anilistQuery', () => {
  it('posts the query and reuses the metadata cache', async () => {
    let calls = 0;
    server.use(
      http.post(ENDPOINT, async ({ request }) => {
        calls += 1;
        const body = (await request.json()) as {
          query: string;
          variables: Record<string, unknown>;
        };
        expect(body.query).toContain('Media');
        expect(body.variables).toEqual({ id: 154587 });
        return HttpResponse.json({ data: { Media: { id: 154587 } } });
      }),
    );
    const repo = new MemoryRepository();
    configureMetadataCache(repo.metadataCache);

    await expect(
      anilistQuery('query { Media { id } }', { id: 154587 }, { cacheKey: 'one' }),
    ).resolves.toEqual({ Media: { id: 154587 } });
    await expect(
      anilistQuery('query { Media { id } }', { id: 154587 }, { cacheKey: 'one' }),
    ).resolves.toEqual({ Media: { id: 154587 } });
    expect(calls).toBe(1);
  });

  it('maps rate limits and GraphQL errors to AppError codes', async () => {
    server.use(
      http.post(ENDPOINT, () =>
        new HttpResponse(null, { status: 429, headers: { 'Retry-After': '7' } }),
      ),
    );
    await expect(anilistQuery('query { x }', {}, { cacheKey: 'two' })).rejects.toMatchObject({
      code: 'rate_limited',
      retryAfter: 7,
    });

    server.use(http.post(ENDPOINT, () => HttpResponse.json({ errors: [{ message: 'bad' }] })));
    await expect(anilistQuery('query { x }', {}, { cacheKey: 'three' })).rejects.toMatchObject({
      code: 'server',
    });
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm exec vitest run src/lib/api/anilist/client.test.ts`

Expected: FAIL with a module-not-found error for `./client`.

- [ ] **Step 3: Implement the types and client**

Create `src/lib/api/anilist/types.ts` with the interfaces above. Create `src/lib/api/anilist/client.ts`:

- `ANILIST_ENDPOINT = 'https://graphql.anilist.co'`.
- `ANILIST_CACHE_PREFIX = 'anilist:'`.
- `ANILIST_CACHE_TTL_MS = 30 * 60_000`.
- Read `readCached<T>(ANILIST_CACHE_PREFIX + options.cacheKey)` first.
- POST `{ query, variables }` with `Content-Type: application/json` and `Accept: application/json`.
- On a non-OK response: `429` → `new AppError('rate_limited', undefined, retryAfter)` using the numeric `retry-after` header; `500–599` → `upstream`; other → `server`.
- On an aborted signal or `AbortError`, throw `new AppError('unknown', 'Request cancelled.')`.
- On a network failure, throw `new AppError('network', 'Could not reach AniList.')`.
- Parse the body as `{ data?: T; errors?: { message?: string }[] }`; if `errors` is non-empty or `data` is missing, throw `new AppError('server')`.
- Write the `data` value with `writeCached(key, data, options.cacheTtlMs ?? ANILIST_CACHE_TTL_MS)`.
- Do not log the body or headers.

- [ ] **Step 4: Run the transport test to verify it passes**

Run: `pnpm exec vitest run src/lib/api/anilist/client.test.ts`

Expected: PASS (2 tests).

- [ ] **Step 5: Write the failing season test**

Create `src/lib/api/anilist/season.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { currentAnimeSeason } from './season';

describe('currentAnimeSeason', () => {
  it.each([
    ['2026-01-15T12:00:00Z', 'WINTER', 2026],
    ['2026-03-31T23:59:59Z', 'WINTER', 2026],
    ['2026-04-01T00:00:00Z', 'SPRING', 2026],
    ['2026-06-30T23:59:59Z', 'SPRING', 2026],
    ['2026-07-01T00:00:00Z', 'SUMMER', 2026],
    ['2026-09-30T23:59:59Z', 'SUMMER', 2026],
    ['2026-10-01T00:00:00Z', 'FALL', 2026],
    ['2026-12-31T23:59:59Z', 'FALL', 2026],
  ] as const)('maps %s to %s %i', (iso, season, year) => {
    expect(currentAnimeSeason(new Date(iso))).toEqual({ season, year });
  });
});
```

- [ ] **Step 6: Run it to verify it fails and implement**

Run: `pnpm exec vitest run src/lib/api/anilist/season.test.ts`

Expected: FAIL with module-not-found.

Implement `currentAnimeSeason(now = new Date())` in `season.ts`: month 0–2 → `WINTER`, 3–5 → `SPRING`, 6–8 → `SUMMER`, 9–11 → `FALL`; year from `now.getFullYear()`.

- [ ] **Step 7: Add the quiet default AniList MSW handler**

Modify `src/test/msw.ts` to add:

```ts
http.post('https://graphql.anilist.co', () =>
  HttpResponse.json({
    data: {
      Page: {
        pageInfo: { currentPage: 1, lastPage: 1, hasNextPage: false, total: 0, perPage: 30 },
        media: [],
      },
    },
  }),
),
```

This keeps existing tests from reaching the real API through `onUnhandledRequest: 'bypass'`.

- [ ] **Step 8: Run both tests, then format**

Run: `pnpm exec vitest run src/lib/api/anilist/client.test.ts src/lib/api/anilist/season.test.ts`
Run: `pnpm exec prettier --write src/lib/api/anilist src/test/msw.ts`

Expected: PASS.

- [ ] **Step 9: Commit (skip if no git repository)**

```bash
git add src/lib/api/anilist src/test/msw.ts
git commit -m "feat: add AniList GraphQL transport"
```

---

### Task 2: Anime page query and mappers

**Files:**
- Create: `src/lib/api/anilist/queries.ts`
- Create: `src/lib/api/anilist/mappers.ts`
- Create: `src/lib/api/anilist/queries.test.ts`
- Create: `src/lib/api/anilist/mappers.test.ts`
- Create: `src/test/fixtures/anilist.ts`
- Modify: `src/lib/types.ts` (add optional AniList fields to `MediaSummary`)

**Interfaces:**
- Consumes: `anilistQuery`, `AnimePageQuery`, `AniListMedia`, `AnimeSummary`, `AnimeTmdbMatch`.
- Produces: `ANIME_PAGE_QUERY`, `animePageVariables()`, `getAnimePage()`, `mapAnime()`, `animeDisplayTitle()`, `stripAniListHtml()`, `toMediaSummary()`.
- `MediaSummary` gains `anilistId?: number | undefined`, `anilistScore?: number | null | undefined`, `animeFormat?: AnimeFormat | null | undefined`.

```ts
export function animePageVariables(query: AnimePageQuery): Record<string, unknown>;
export async function getAnimePage(
  query: AnimePageQuery,
  signal?: AbortSignal,
): Promise<AnimePageResult>;
export function mapAnime(raw: AniListMedia): AnimeSummary;
export function animeDisplayTitle(anime: Pick<AnimeSummary, 'id' | 'title'>): string;
export function stripAniListHtml(value: string | null | undefined): string;
export function toMediaSummary(anime: AnimeSummary, match: AnimeTmdbMatch): MediaSummary;
```

- [ ] **Step 1: Create the shared fixture**

Create `src/test/fixtures/anilist.ts` with a complete `frierenRaw: AniListMedia`:

```ts
import type { AniListMedia } from '@/lib/api/anilist/types';

export const frierenRaw: AniListMedia = {
  id: 154587,
  idMal: 52991,
  title: {
    romaji: 'Sousou no Frieren',
    english: 'Frieren: Beyond Journey’s End',
    native: '葬送のフリーレン',
  },
  description: 'The elf mage Frieren<br>walks a new road &amp; remembers the past.',
  coverImage: {
    extraLarge: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx154587.jpg',
    large: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx154587.jpg',
    color: '#bbf1a1',
  },
  bannerImage: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/154587.jpg',
  season: 'FALL',
  seasonYear: 2023,
  format: 'TV',
  status: 'FINISHED',
  episodes: 28,
  duration: 24,
  averageScore: 92,
  meanScore: 91,
  popularity: 500000,
  favourites: 80000,
  genres: ['Adventure', 'Drama', 'Fantasy'],
  isAdult: false,
  startDate: { year: 2023, month: 9, day: 29 },
  studios: { nodes: [{ name: 'Madhouse' }] },
};

export const untitledRaw: AniListMedia = {
  ...frierenRaw,
  id: 999999999,
  title: { romaji: null, english: null, native: null },
};

export function anilistPageResponse(
  media: AniListMedia[],
  pageInfo: Partial<{
    currentPage: number;
    lastPage: number;
    hasNextPage: boolean;
    total: number;
    perPage: number;
  }> = {},
): { data: { Page: { pageInfo: Record<string, unknown>; media: AniListMedia[] } } } {
  return {
    data: {
      Page: {
        pageInfo: {
          currentPage: 1,
          lastPage: 1,
          hasNextPage: false,
          total: media.length,
          perPage: 30,
          ...pageInfo,
        },
        media,
      },
    },
  };
}
```

- [ ] **Step 2: Write the failing mapper test**

Create `src/lib/api/anilist/mappers.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { frierenRaw, untitledRaw } from '@/test/fixtures/anilist';
import { animeDisplayTitle, mapAnime, stripAniListHtml, toMediaSummary } from './mappers';

describe('anime mappers', () => {
  it('maps raw media, strips HTML and converts the score', () => {
    const anime = mapAnime(frierenRaw);
    expect(anime).toMatchObject({
      id: 154587,
      popularity: 500000,
      averageScore: 92,
      genres: ['Adventure', 'Drama', 'Fantasy'],
      studios: ['Madhouse'],
    });
    expect(stripAniListHtml(anime.description)).toBe(
      'The elf mage Frieren walks a new road & remembers the past.',
    );

    const media = toMediaSummary(anime, { mediaType: 'tv', tmdbId: 209867 });
    expect(media).toMatchObject({
      id: 209867,
      mediaType: 'tv',
      title: 'Frieren: Beyond Journey’s End',
      posterPath: frierenRaw.coverImage.extraLarge,
      year: '2023',
      voteAverage: 9.2,
      voteCount: 0,
      anilistId: 154587,
      anilistScore: 92,
      animeFormat: 'TV',
    });
  });

  it('falls back to an id label when every title is null', () => {
    const anime = mapAnime(untitledRaw);
    expect(animeDisplayTitle(anime)).toBe('Anime #999999999');
    expect(toMediaSummary(anime, { mediaType: 'tv', tmdbId: 1 }).title).toBe('Anime #999999999');
  });
});
```

- [ ] **Step 3: Run it to verify it fails**

Run: `pnpm exec vitest run src/lib/api/anilist/mappers.test.ts`

Expected: FAIL with module-not-found for `./mappers`.

- [ ] **Step 4: Add the optional fields to `MediaSummary`**

In `src/lib/types.ts`, add to `MediaSummary`:

```ts
/** AniList id when the card came from the anime section. */
anilistId?: number | undefined;
/** AniList 0–100 average score. */
anilistScore?: number | null | undefined;
/** AniList format label (TV, MOVIE, OVA, ONA, SPECIAL, …). */
animeFormat?: AnimeFormat | null | undefined;
```

Import `AnimeFormat` as a type from `@/lib/api/anilist/types`. Keep it type-only to avoid a runtime cycle.

- [ ] **Step 5: Implement queries and mappers**

`queries.ts`:

- `ANIME_PAGE_QUERY` must contain `Page`, `pageInfo`, `media(`, `type: ANIME`, `isAdult: false`, and every field in the spec's query.
- `animePageVariables(query)` returns `{ page, perPage, sort: [query.sort], ... }`; only add `format: [query.format]`, `status: [query.status]`, `season`, `seasonYear: query.year`, `genre`, `search` when present.
- `getAnimePage(query, signal)` calls `anilistQuery<{ Page: { pageInfo: AnimePageInfo; media: AniListMedia[] } }>(ANIME_PAGE_QUERY, animePageVariables(query), { cacheKey: animeListCacheKey(query), ...(signal ? { signal } : {}) })`, then maps `items: page.media.map(mapAnime)`.
- `animeListCacheKey(query)` is a stable colon-separated string built from every filter plus page/perPage; export it for Task 7's tests if useful.

`mappers.ts`:

- `mapAnime` normalizes arrays and numbers: `popularity: raw.popularity ?? 0`, `favourites: raw.favourites ?? 0`, `genres: raw.genres ?? []`, `isAdult: raw.isAdult === true`, `studios: raw.studios?.nodes.map((node) => node.name).filter(Boolean) ?? []`.
- `animeDisplayTitle` returns the first non-empty `english`, `romaji`, `native`, else `Anime #${anime.id}`.
- `stripAniListHtml` replaces `<br>` with a space, strips tags, decodes `&amp; &quot; &#39; &lt; &gt; &nbsp;`, and collapses whitespace.
- `toMediaSummary` sets `overview: stripAniListHtml(anime.description)`, `posterPath: anime.coverImage.extraLarge ?? anime.coverImage.large`, `backdropPath: anime.bannerImage`, `year: anime.seasonYear === null ? null : String(anime.seasonYear)`, `voteAverage: (anime.averageScore ?? 0) / 10`, `voteCount: 0`, `genreIds: []`, `adult: false`, and the three AniList fields.

- [ ] **Step 6: Run the mapper test to verify it passes**

Run: `pnpm exec vitest run src/lib/api/anilist/mappers.test.ts`

Expected: PASS (2 tests).

- [ ] **Step 7: Write and run the query-variable test**

Create `src/lib/api/anilist/queries.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { ANIME_PAGE_QUERY, animePageVariables } from './queries';

describe('anime page query', () => {
  it('maps filters to AniList variables and omits absent filters', () => {
    expect(
      animePageVariables({
        page: 2,
        perPage: 30,
        sort: 'TRENDING_DESC',
        format: 'TV',
        year: 2026,
        search: 'frieren',
      }),
    ).toEqual({
      page: 2,
      perPage: 30,
      sort: ['TRENDING_DESC'],
      format: ['TV'],
      seasonYear: 2026,
      search: 'frieren',
    });
  });

  it('never requests adult entries', () => {
    expect(ANIME_PAGE_QUERY).toContain('isAdult: false');
    expect(ANIME_PAGE_QUERY).toContain('type: ANIME');
    expect(animePageVariables({ page: 1, perPage: 30, sort: 'POPULARITY_DESC' })).not.toHaveProperty(
      'format',
    );
  });
});
```

Run: `pnpm exec vitest run src/lib/api/anilist/queries.test.ts`

Expected: PASS.

- [ ] **Step 8: Format and commit**

Run: `pnpm exec prettier --write src/lib/api/anilist src/lib/types.ts src/test/fixtures/anilist.ts`

```bash
git add src/lib/api/anilist src/lib/types.ts src/test/fixtures/anilist.ts
git commit -m "feat: map AniList pages to media summaries"
```

---

### Task 3: Bundled AniList → TMDB map and fallback search

**Files:**
- Create: `scripts/build-anime-map.mjs`
- Create: `src/data/anime-tmdb-map.json` (generated)
- Create: `src/lib/api/anilist/tmdb-map.ts`
- Create: `src/lib/api/anilist/tmdb-map.test.ts`
- Modify: `package.json` (add `anime:map`)

**Interfaces:**
- Consumes: `AnimeSummary`, `AnimeTmdbMatch`, `animeDisplayTitle`, `tmdbGet`, `TmdbMediaItem`, `TmdbPaged`, `fuzzyScore`, `readCached`/`writeCached`.
- Produces: `getBundledAnimeMatch()`, `resolveAnimeMatch()`.

```ts
export async function getBundledAnimeMatch(anilistId: number): Promise<AnimeTmdbMatch | null>;

export interface ResolveAnimeMatchOptions {
  allowSearch: boolean;
  signal?: AbortSignal | undefined;
}

export async function resolveAnimeMatch(
  anime: AnimeSummary,
  options: ResolveAnimeMatchOptions,
): Promise<AnimeTmdbMatch | null>;
```

- [ ] **Step 1: Write the map build script**

Create `scripts/build-anime-map.mjs`:

```js
import { readFile, writeFile } from 'node:fs/promises';

const SOURCE = 'https://raw.githubusercontent.com/Fribb/anime-lists/master/anime-list-mini.json';
const OUTPUT = new URL('../src/data/anime-tmdb-map.json', import.meta.url);
const sourceFlag = process.argv.indexOf('--source');
const source = sourceFlag >= 0 ? process.argv[sourceFlag + 1] : SOURCE;
if (!source) throw new Error('Missing path after --source');

const data = source.startsWith('http')
  ? await (await fetch(source)).json()
  : JSON.parse(await readFile(source, 'utf8'));

const map = {};
for (const entry of data) {
  if (typeof entry.anilist_id !== 'number' || !entry.themoviedb_id) continue;
  const movie = Array.isArray(entry.themoviedb_id.movie)
    ? entry.themoviedb_id.movie[0]
    : entry.themoviedb_id.movie;
  const tv = Array.isArray(entry.themoviedb_id.tv)
    ? entry.themoviedb_id.tv[0]
    : entry.themoviedb_id.tv;
  const tmdbId = typeof movie === 'number' ? movie : typeof tv === 'number' ? tv : null;
  if (typeof tmdbId !== 'number' || !Number.isInteger(tmdbId) || tmdbId <= 0) continue;
  map[entry.anilist_id] = [typeof movie === 'number' ? 'movie' : 'tv', tmdbId];
}

const sorted = Object.fromEntries(
  Object.entries(map)
    .map(([id, value]) => [Number(id), value])
    .sort(([left], [right]) => left - right),
);
const json = JSON.stringify(sorted);
await writeFile(OUTPUT, `${json}\n`);
console.log(`source: ${source}`);
console.log(`entries: ${data.length}`);
console.log(`mapped: ${Object.keys(sorted).length}`);
console.log(`bytes: ${json.length}`);
```

- [ ] **Step 2: Generate the data and register the script**

Run: `node scripts/build-anime-map.mjs`

Expected: `mapped: 8294` (± a few as the upstream dataset changes) and `bytes` around 180,000.

Add to `package.json` scripts: `"anime:map": "node scripts/build-anime-map.mjs"`.

- [ ] **Step 3: Write the failing lookup test**

Create `src/lib/api/anilist/tmdb-map.test.ts`:

```ts
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { configureMetadataCache } from '@/lib/api/tmdb/cache';
import { MemoryRepository } from '@/lib/db/memory';
import { server } from '@/test/msw';
import { frierenRaw, untitledRaw } from '@/test/fixtures/anilist';
import { mapAnime } from './mappers';
import { getBundledAnimeMatch, resolveAnimeMatch } from './tmdb-map';

afterEach(() => {
  vi.unstubAllEnvs();
  configureMetadataCache(null);
});

describe('anime to TMDB mapping', () => {
  it('reads the bundled map', async () => {
    await expect(getBundledAnimeMatch(154587)).resolves.toEqual({
      mediaType: 'tv',
      tmdbId: 209867,
    });
    await expect(getBundledAnimeMatch(999999999)).resolves.toBeNull();
  });

  it('falls back to a filtered TMDB search and caches the match', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    const repo = new MemoryRepository();
    configureMetadataCache(repo.metadataCache);
    let calls = 0;
    server.use(
      http.get('https://api.themoviedb.org/3/search/tv', () => {
        calls += 1;
        return HttpResponse.json({
          page: 1,
          total_pages: 1,
          total_results: 2,
          results: [
            {
              id: 1,
              name: 'Live action impostor',
              original_name: 'Frieren',
              first_air_date: '2023-09-29',
              original_language: 'en',
              genre_ids: [18],
            },
            {
              id: 22,
              name: 'Sousou no Frieren',
              original_name: 'Sousou no Frieren',
              first_air_date: '2023-09-29',
              original_language: 'ja',
              genre_ids: [16, 12],
            },
          ],
        });
      }),
      http.get('https://api.themoviedb.org/3/search/movie', () =>
        HttpResponse.json({ page: 1, total_pages: 1, total_results: 0, results: [] }),
      ),
    );

    const anime = mapAnime({ ...untitledRaw, id: 999999999, title: { romaji: 'Sousou no Frieren', english: 'Frieren', native: null } });
    await expect(resolveAnimeMatch(anime, { allowSearch: true })).resolves.toEqual({
      mediaType: 'tv',
      tmdbId: 22,
    });
    await expect(resolveAnimeMatch(anime, { allowSearch: true })).resolves.toEqual({
      mediaType: 'tv',
      tmdbId: 22,
    });
    expect(calls).toBe(1);
  });

  it('does not search without a TMDB key', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', '');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    const anime = mapAnime({ ...frierenRaw, id: 999999998 });
    await expect(resolveAnimeMatch(anime, { allowSearch: true })).resolves.toBeNull();
  });
});
```

- [ ] **Step 4: Run the test to verify it fails**

Run: `pnpm exec vitest run src/lib/api/anilist/tmdb-map.test.ts`

Expected: FAIL with module-not-found for `./tmdb-map`.

- [ ] **Step 5: Implement `tmdb-map.ts`**

- `getBundledAnimeMatch` loads the JSON once via dynamic import:
  ```ts
  const module = await import('@/data/anime-tmdb-map.json');
  const raw = module.default as Record<string, ['movie' | 'tv', number]>;
  ```
  Build a `Map<number, AnimeTmdbMatch>` once in a module-level promise. Return `null` when the id is absent or the import fails.
- `resolveAnimeMatch`: return the bundled match first. If absent and `!options.allowSearch`, return `null` without touching the cache.
- Read `anilist:match:${anime.id}` with `readCached<AnimeTmdbMatch | { miss: true }>`. Return `null` for a cached miss, otherwise the cached match.
- Search TMDB in parallel:
  ```ts
  const query = animeDisplayTitle(anime);
  const [tv, movie] = await Promise.all([
    tmdbGet<TmdbPaged<TmdbMediaItem>>('/search/tv', { query, include_adult: 'false' }, requestSignal),
    tmdbGet<TmdbPaged<TmdbMediaItem>>('/search/movie', { query, include_adult: 'false' }, requestSignal),
  ]);
  ```
  Use `{ signal }` only when present, matching the existing `requestOptions` pattern.
- Score every candidate:
  - Reject when `candidate.original_language !== 'ja'` or `!candidate.genre_ids?.includes(16)`.
  - Candidate title is `name ?? title`, original title is `original_name ?? original_title`.
  - `titleScore = Math.max(fuzzyScore(query, candidateTitle), fuzzyScore(query, originalTitle ?? ''))`.
  - `yearBonus`: 2 for an exact `seasonYear` year from `first_air_date`/`release_date`, 1 within ±1, else 0.
  - `typeBonus`: 5 when the candidate came from TV and `anime.format !== 'MOVIE'`, or from movie and `anime.format === 'MOVIE'`.
  - Require `titleScore + yearBonus + typeBonus >= 55`.
  - Pick the highest total; tie-break by TMDB `popularity`.
- Map the winning candidate to `{ mediaType: sourceType, tmdbId: candidate.id }`.
- Cache a match for 30 days and a miss for 24 hours. Catch `missing_key`/`network` and return `null` without writing a negative cache for a missing key.
- Export `MAX_FALLBACK_SEARCHES_PER_PAGE = 6` for Task 7 if needed, or keep the cap in `cards.ts`.

- [ ] **Step 6: Run the lookup test to verify it passes**

Run: `pnpm exec vitest run src/lib/api/anilist/tmdb-map.test.ts`

Expected: PASS (3 tests).

- [ ] **Step 7: Format and commit**

Run: `pnpm exec prettier --write scripts/build-anime-map.mjs src/lib/api/anilist/tmdb-map.ts src/lib/api/anilist/tmdb-map.test.ts src/data/anime-tmdb-map.json package.json`

```bash
git add scripts/build-anime-map.mjs src/data/anime-tmdb-map.json src/lib/api/anilist/tmdb-map.ts src/lib/api/anilist/tmdb-map.test.ts package.json
git commit -m "feat: map AniList ids to TMDB"
```

---

### Task 4: Media bridge, AniList artwork, rating label and copy

**Files:**
- Create: `src/lib/api/anilist/labels.ts`
- Create: `src/lib/api/anilist/labels.test.ts`
- Create: `src/components/media/media-card.test.tsx`
- Modify: `src/lib/api/tmdb/images.ts`
- Modify: `src/lib/api/tmdb/images.test.ts`
- Modify: `src/components/media/artwork.tsx`
- Modify: `src/components/media/rating.ts`
- Modify: `src/components/media/rating.test.ts`
- Modify: `src/components/media/media-card.tsx`
- Modify: `src/lib/i18n/strings.en.ts`
- Modify: `src/lib/i18n/strings.ar.ts`

**Interfaces:**
- Consumes: `AnimeFormat`, `MediaSummary` with AniList fields, `strings`.
- Produces: `artworkUrl()`, `artworkSrcSet()`, `animeFormatLabel()`, AniList rating display.

```ts
export function artworkUrl(path: string | null | undefined, size: TmdbImageSize): string | null;
export function artworkSrcSet(
  path: string | null | undefined,
  sizes: TmdbImageSize[],
): string | null;
export function animeFormatLabel(format: AnimeFormat | null | undefined): string | null;
```

- [ ] **Step 1: Write the failing artwork test**

Append to `src/lib/api/tmdb/images.test.ts`:

```ts
it('passes AniList CDN artwork through and rejects other absolute URLs', () => {
  const anilist =
    'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx154587.jpg';
  expect(artworkUrl(anilist, 'w500')).toBe(anilist);
  expect(artworkSrcSet(anilist, ['w342', 'w500'])).toBeNull();
  expect(artworkUrl('https://evil.example/poster.jpg', 'w500')).toBeNull();
  expect(artworkSrcSet('https://evil.example/poster.jpg', ['w342'])).toBeNull();
});
```

Import `artworkSrcSet` and `artworkUrl` from `./images`.

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm exec vitest run src/lib/api/tmdb/images.test.ts`

Expected: FAIL because `artworkUrl`/`artworkSrcSet` are not exported.

- [ ] **Step 3: Implement and wire the artwork helpers**

In `images.ts`:

- `ANILIST_IMAGE_PREFIX = 'https://s4.anilist.co/'`.
- `artworkUrl`: return `path` when it starts with the prefix; otherwise `imageUrl(path, size)`. Any other absolute URL returns `null` because `imageUrl` requires a leading `/`.
- `artworkSrcSet`: return `null` for the AniList prefix; otherwise `imageSrcSet`.
- In `Artwork`, replace `imageUrl`/`imageSrcSet` with the new helpers. Keep the fallback and load-failure behavior.
- Add a small `Artwork` test to `src/components/media/media-card.test.tsx` (import `render` from `@testing-library/react` and `Artwork`):

```tsx
const { container } = render(
  <Artwork
    path="https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx154587.jpg"
    alt=""
    size="w342"
  />,
);
expect(container.querySelector('img')?.getAttribute('src')).toContain('s4.anilist.co');

const missing = render(<Artwork path={null} alt="" size="w342" fallback={<span>FR</span>} />);
expect(missing.getByText('FR')).toBeInTheDocument();
```

- [ ] **Step 4: Write the failing rating and label tests**

Add to `src/components/media/rating.test.ts`:

```ts
it('prefers a positive AniList score and labels it honestly', () => {
  expect(
    displayRating({
      ...baseItem,
      anilistScore: 92,
      voteAverage: 7.8,
      voteCount: 1200,
    }),
  ).toMatchObject({ value: 9.2, votes: 0, label: strings.title.anilist, source: 'anilist' });
});
```

Create `src/lib/api/anilist/labels.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { strings } from '@/lib/strings';
import { animeFormatLabel } from './labels';

describe('animeFormatLabel', () => {
  it('maps every AniList format and handles null', () => {
    expect(animeFormatLabel('TV')).toBe(strings.anime.formats.tv);
    expect(animeFormatLabel('OVA')).toBe(strings.anime.formats.ova);
    expect(animeFormatLabel(null)).toBeNull();
  });
});
```

- [ ] **Step 5: Run them to verify they fail and implement**

Run: `pnpm exec vitest run src/components/media/rating.test.ts src/lib/api/anilist/labels.test.ts`

Expected: FAIL for the missing label and `source: 'anilist'`.

- Add `'anilist'` to `DisplayRating['source']`.
- In `displayRating`, check `anilistScore` before IMDb and return `{ value: item.anilistScore / 10, votes: 0, label: strings.title.anilist, source: 'anilist' }`.
- Create `labels.ts` with a switch over all seven formats, returning `strings.anime.formats.*`; null/unknown returns `null`.

- [ ] **Step 6: Add the copy**

Add to `stringsEn` and mirror in `stringsAr`:

- `nav.anime`
- `home.popularAnime`
- `title.anilist`
- `shortcuts.goAnime`
- the full `anime` object from the spec: `title`, `description`, `attribution`, `search`, `searchPlaceholder`, `thisSeason`, `results`, `empty`, `errorTitle`, `errorBody`, `loadMoreFailed`, `keyRequiredTitle`, `keyRequiredBody`, `notLinked`, `notLinkedBody`, `openOnAniList`, `score`, `popularity`, `episodes`, `infoTitle`, `filters.{sort,format,status,season,year,genre,any,clear}`, `sorts.{popular,topRated,trending,newest,favourites}`, `formats.{tv,tvShort,movie,special,ova,ona,music}`, `statuses.{airing,finished,upcoming,cancelled,hiatus}`, `seasons.{winter,spring,summer,fall}`.
- Append `Anime data by AniList.` / `بيانات الأنمي من AniList.` to `settings.attribution`.

Arabic values:
- `nav.anime`: `'أنمي'`
- `home.popularAnime`: `'أنمي شائع'`
- `title.anilist`: `'AniList'`
- `anime.title`: `'أنمي'`
- `anime.filters.sort`: `'الترتيب'`
- `anime.sorts`: `'الأكثر شعبية'`, `'الأعلى تقييمًا'`, `'الأكثر رواجًا'`, `'الأحدث'`, `'الأكثر تفضيلًا'`
- `anime.formats`: `'تلفزيون'`, `'تلفزيون قصير'`, `'فيلم'`, `'خاصة'`, `'OVA'`, `'ONA'`, `'موسيقى'`
- `anime.statuses`: `'يُعرض'`, `'منتهي'`, `'قادم'`, `'ملغى'`, `'متوقف'`
- `anime.seasons`: `'الشتاء'`, `'الربيع'`, `'الصيف'`, `'الخريف'`

Keep `{placeholders}` untouched; there are no placeholders in this block.

- [ ] **Step 7: Update `MediaCard`**

- Import `animeFormatLabel`.
- `const typeLabel = animeFormatLabel(item.animeFormat) ?? (item.mediaType === 'tv' ? strings.title.tvShow : strings.title.movie);`
- Skip the IMDb lookup when an AniList score exists:
  ```ts
  const wantsImdb = item.anilistScore == null || item.anilistScore <= 0;
  const fetchedRating = useImdbRating(item, null, wantsImdb);
  ```
- Keep the existing rating display and library behavior.

- [ ] **Step 8: Write the failing `MediaCard` test**

Create `src/components/media/media-card.test.tsx`:

```tsx
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { strings } from '@/lib/strings';
import { createTestPlatform, renderWithProviders } from '@/test/render';
import { MediaCard } from './media-card';

describe('MediaCard', () => {
  it('shows the AniList score and format without fetching IMDb', async () => {
    const imdbRatings = vi.fn(async () => ({}));
    const platform = createTestPlatform({ tmdbSource: 'builtin', imdbConfigured: true, imdbRatings });

    renderWithProviders(
      <MediaCard
        item={{
          id: 209867,
          mediaType: 'tv',
          title: 'Frieren',
          overview: 'An elf walks.',
          posterPath: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx154587.jpg',
          backdropPath: null,
          year: '2023',
          voteAverage: 9.2,
          voteCount: 0,
          genreIds: [],
          popularity: 500000,
          adult: false,
          anilistScore: 92,
          animeFormat: 'TV',
        }}
      />,
      { platform },
    );

    expect((await screen.findAllByText('9.2')).length).toBeGreaterThan(0);
    expect(screen.getAllByText(strings.title.anilist).length).toBeGreaterThan(0);
    expect(screen.getAllByText(strings.anime.formats.tv).length).toBeGreaterThan(0);
    expect(imdbRatings).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 9: Run the task's tests**

Run: `pnpm exec vitest run src/lib/api/tmdb/images.test.ts src/components/media/rating.test.ts src/lib/api/anilist/labels.test.ts src/components/media/media-card.test.tsx`

Expected: PASS.

- [ ] **Step 10: Format, typecheck the string dictionary, and commit**

Run: `pnpm typecheck`
Run: `pnpm exec prettier --write src/lib/api/tmdb/images.ts src/lib/api/tmdb/images.test.ts src/components/media src/lib/api/anilist/labels.ts src/lib/api/anilist/labels.test.ts src/lib/i18n`

```bash
git add src/lib/api/tmdb/images.ts src/lib/api/tmdb/images.test.ts src/components/media src/lib/api/anilist/labels.ts src/lib/api/anilist/labels.test.ts src/lib/i18n
git commit -m "feat: render AniList artwork and scores"
```

---

### Task 5: External-link and native-fetch allowlists

**Files:**
- Create: `src/lib/security/provider-policy.test.ts`
- Modify: `src/lib/security/provider-policy.ts`
- Modify: `src/lib/platform/native/http.ts`
- Modify: `src/lib/platform/native/http.test.ts`

**Interfaces:**
- Consumes: `PLATFORM_EXTERNAL_ALLOW`, `EXEMPT_HOSTS`.
- Produces: `isAllowedExternalUrl('https://anilist.co/anime/154587') === true`; AniList requests keep no provider headers on mobile.

- [ ] **Step 1: Write the failing policy test**

Create `src/lib/security/provider-policy.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { isAllowedExternalUrl } from './provider-policy';

describe('external link policy', () => {
  it('allows the AniList entry page and rejects look-alike hosts', () => {
    expect(isAllowedExternalUrl('https://anilist.co/anime/154587')).toBe(true);
    expect(isAllowedExternalUrl('https://www.anilist.co/anime/154587')).toBe(true);
    expect(isAllowedExternalUrl('https://anilist.co.evil.test/anime/154587')).toBe(false);
    expect(isAllowedExternalUrl('http://anilist.co/anime/154587')).toBe(false);
  });
});
```

- [ ] **Step 2: Run it to verify it fails and add the allowlist**

Run: `pnpm exec vitest run src/lib/security/provider-policy.test.ts`

Expected: FAIL for the AniList URL.

Add to `PLATFORM_EXTERNAL_ALLOW`: `/^https:\/\/(www\.)?anilist\.co\//i`.

- [ ] **Step 3: Write the failing native test**

Append to `src/lib/platform/native/http.test.ts`:

```ts
it('keeps AniList on its own origin and sends the JSON POST body', async () => {
  const bridge = createFakeBridge();
  const run = createNativeFetch(bridge);
  setNativeStreamReferer('vidy.st');

  await run('https://graphql.anilist.co', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{"query":"{ x }"}',
  });

  const sent = bridge.requests[0];
  expect(sent?.method).toBe('POST');
  expect(sent?.body).toBe('{"query":"{ x }"}');
  expect(sent?.headers.referer).toBeUndefined();
  expect(sent?.headers.origin).toBeUndefined();
});
```

- [ ] **Step 4: Run it to verify it fails and add the exemption**

Run: `pnpm exec vitest run src/lib/platform/native/http.test.ts`

Expected: FAIL because the provider referer is attached.

Add `'anilist.co'` to `EXEMPT_HOSTS` in `src/lib/platform/native/http.ts`. Keep the list alphabetical-ish near the other API hosts.

- [ ] **Step 5: Run both tests and commit**

Run: `pnpm exec vitest run src/lib/security/provider-policy.test.ts src/lib/platform/native/http.test.ts`

Expected: PASS.

```bash
git add src/lib/security/provider-policy.ts src/lib/security/provider-policy.test.ts src/lib/platform/native/http.ts src/lib/platform/native/http.test.ts
git commit -m "feat: allow AniList links and mobile requests"
```

---

### Task 6: Anime filter state and filter bar

**Files:**
- Create: `src/lib/api/anilist/options.ts`
- Create: `src/features/anime/anime-filters.ts`
- Create: `src/features/anime/anime-filters.test.ts`
- Create: `src/features/anime/anime-filter-bar.tsx`
- Create: `src/features/anime/anime-filter-bar.test.tsx`

**Interfaces:**
- Consumes: `AnimeFilters`, `AnimeFormat`, `AnimeSeason`, `AnimeSort`, `AnimeStatus`, `currentAnimeSeason`, `FilterSelect`.
- Produces: the option constants, URL state helpers and `AnimeFilterBar`.

```ts
export const ANIME_SORTS: readonly AnimeSort[];
export const ANIME_FORMATS: readonly AnimeFormat[];
export const ANIME_STATUSES: readonly AnimeStatus[];
export const ANIME_SEASONS: readonly AnimeSeason[];
export const ANIME_GENRES: readonly string[];

export interface AnimeState {
  sort: AnimeSort;
  format?: AnimeFormat | undefined;
  status?: AnimeStatus | undefined;
  season?: AnimeSeason | undefined;
  year?: number | undefined;
  q?: string | undefined;
}

export const DEFAULT_ANIME_STATE: AnimeState;
export function emptyAnimeState(): AnimeState;
export function readAnimeState(params: URLSearchParams): AnimeState;
export function writeAnimeState(state: AnimeState): URLSearchParams;
export function toAnimeFilters(state: AnimeState): AnimeFilters;
export function hasAnimeFilters(state: AnimeState): boolean;
export function thisSeasonState(now?: Date): AnimeState;
export function animeYearOptions(now?: Date, back?: number): number[];

export interface AnimeFilterBarProps {
  state: AnimeState;
  onChange: (patch: Partial<AnimeState>) => void;
  onReset: () => void;
}
export function AnimeFilterBar(props: AnimeFilterBarProps): React.JSX.Element;
```

- [ ] **Step 1: Write the failing filter-state test**

Create `src/features/anime/anime-filters.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  emptyAnimeState,
  readAnimeState,
  thisSeasonState,
  toAnimeFilters,
  writeAnimeState,
} from './anime-filters';

describe('anime URL state', () => {
  it('round-trips every filter', () => {
    const state = {
      sort: 'TRENDING_DESC' as const,
      format: 'TV' as const,
      status: 'RELEASING' as const,
      season: 'FALL' as const,
      year: 2026,
      q: 'frieren',
    };
    expect(readAnimeState(writeAnimeState(state))).toEqual(state);
    expect(toAnimeFilters(state)).toEqual({
      sort: 'TRENDING_DESC',
      format: 'TV',
      status: 'RELEASING',
      season: 'FALL',
      year: 2026,
      search: 'frieren',
    });
  });

  it('ignores unknown values and defaults the sort', () => {
    expect(readAnimeState(new URLSearchParams('sort=nope&format=BAD&year=12'))).toEqual({
      sort: 'POPULARITY_DESC',
    });
    expect(emptyAnimeState()).toEqual({ sort: 'POPULARITY_DESC' });
  });

  it('builds the current season preset', () => {
    expect(thisSeasonState(new Date('2026-04-10T00:00:00Z'))).toEqual({
      sort: 'TRENDING_DESC',
      season: 'SPRING',
      year: 2026,
    });
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm exec vitest run src/features/anime/anime-filters.test.ts`

Expected: FAIL with module-not-found.

- [ ] **Step 3: Implement the options and state helpers**

Create `options.ts` with the five readonly arrays:

- Sorts: `POPULARITY_DESC`, `SCORE_DESC`, `TRENDING_DESC`, `START_DATE_DESC`, `FAVOURITES_DESC`.
- Formats: `TV`, `TV_SHORT`, `MOVIE`, `SPECIAL`, `OVA`, `ONA`, `MUSIC`.
- Statuses: `RELEASING`, `FINISHED`, `NOT_YET_RELEASED`, `CANCELLED`, `HIATUS`.
- Seasons: `WINTER`, `SPRING`, `SUMMER`, `FALL`.
- Genres: Action, Adventure, Comedy, Drama, Ecchi, Fantasy, Horror, Mahou Shoujo, Mecha, Music, Mystery, Psychological, Romance, Sci-Fi, Slice of Life, Sports, Supernatural, Thriller. Do **not** include `Hentai`.

Add type guards `isAnimeSort`, `isAnimeFormat`, etc., using `.includes(value as ...)`.

`anime-filters.ts`:

- `DEFAULT_ANIME_STATE = { sort: 'POPULARITY_DESC' }`.
- `emptyAnimeState()` returns a fresh object.
- `readAnimeState` reads `sort`, `format`, `status`, `season`, `year`, `q`; validate with the guards and year range `1950..current+1`; trim `q` and omit when empty.
- `writeAnimeState` omits the default sort and empty values.
- `toAnimeFilters` maps `q` → `search`.
- `hasAnimeFilters` is true when `sort !== 'POPULARITY_DESC'` or any optional field is set.
- `thisSeasonState` uses `currentAnimeSeason` and returns `{ sort: 'TRENDING_DESC', season, year }`.
- `animeYearOptions(now = new Date(), back = 30)` returns `current+1` down to `current-back`.

- [ ] **Step 4: Run the filter-state test to verify it passes**

Run: `pnpm exec vitest run src/features/anime/anime-filters.test.ts`

Expected: PASS (3 tests).

- [ ] **Step 5: Write the failing filter-bar test**

Create `src/features/anime/anime-filter-bar.test.tsx`:

```tsx
import { act, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { strings } from '@/lib/strings';
import { renderWithProviders } from '@/test/render';
import { AnimeFilterBar } from './anime-filter-bar';
import { emptyAnimeState } from './anime-filters';

afterEach(() => {
  vi.useRealTimers();
});

describe('AnimeFilterBar', () => {
  it('reports select changes', async () => {
    const onChange = vi.fn();
    renderWithProviders(
      <AnimeFilterBar state={emptyAnimeState()} onChange={onChange} onReset={vi.fn()} />,
    );

    await userEvent.selectOptions(
      screen.getByLabelText(strings.anime.filters.format),
      'TV',
    );
    expect(onChange).toHaveBeenCalledWith({ format: 'TV' });
  });

  it('debounces the search box', () => {
    vi.useFakeTimers();
    const onChange = vi.fn();
    renderWithProviders(
      <AnimeFilterBar state={emptyAnimeState()} onChange={onChange} onReset={vi.fn()} />,
    );

    fireEvent.change(screen.getByLabelText(strings.anime.search), {
      target: { value: 'frieren' },
    });
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(onChange).toHaveBeenCalledWith({ q: 'frieren' });
  });

  it('shows the reset action only when filters are active', () => {
    const { rerender } = renderWithProviders(
      <AnimeFilterBar state={emptyAnimeState()} onChange={vi.fn()} onReset={vi.fn()} />,
    );
    expect(screen.queryByRole('button', { name: strings.anime.filters.clear })).toBeNull();

    rerender(
      <AnimeFilterBar
        state={{ sort: 'POPULARITY_DESC', format: 'TV' }}
        onChange={vi.fn()}
        onReset={vi.fn()}
      />,
    );
    expect(
      screen.getByRole('button', { name: strings.anime.filters.clear }),
    ).toBeInTheDocument();
  });
});
```

- [ ] **Step 6: Run it to verify it fails and implement the bar**

Run: `pnpm exec vitest run src/features/anime/anime-filter-bar.test.tsx`

Expected: FAIL with module-not-found.

Implement `AnimeFilterBar`:

- A search `<input>` with `aria-label={strings.anime.search}`, placeholder `strings.anime.searchPlaceholder`, and a `Search` icon. Local `search` state initialized from `state.q ?? ''`, synced when `state.q` changes.
- Debounce effect on `search`: when `search !== (state.q ?? '')`, wait 300 ms and call `onChange({ q: search.trim() || undefined })`. Keep `onChange` in a ref so the timer is not reset by a new function identity.
- Six `FilterSelect`s: sort, format, status, season, year, genre. Use `ArrowUpDown`, `Clapperboard`, `Radio`, `CalendarDays`, `Tags`, `Sparkles` icons. Values use `''` for "any"; map back to `undefined` on change.
- Sort options use `ANIME_SORTS` in the spec order; labels `strings.anime.sorts.*`.
- Year options use `animeYearOptions()` with `''` for any.
- Genre options use `ANIME_GENRES`.
- A reset button with `X` and `strings.anime.filters.clear` shown only when `hasAnimeFilters(state)`.
- Wrap in `<div className="mb-8 flex flex-wrap items-end gap-x-5 gap-y-3 border-y border-border py-4">`.

- [ ] **Step 7: Run the filter-bar test to verify it passes**

Run: `pnpm exec vitest run src/features/anime/anime-filter-bar.test.tsx`

Expected: PASS (3 tests).

- [ ] **Step 8: Format and commit**

Run: `pnpm exec prettier --write src/lib/api/anilist/options.ts src/features/anime`

```bash
git add src/lib/api/anilist/options.ts src/features/anime
git commit -m "feat: add anime URL filters"
```

---

### Task 7: Anime card mapping and data hooks

**Files:**
- Create: `src/lib/api/anilist/cards.ts`
- Create: `src/lib/api/anilist/cards.test.ts`
- Create: `src/features/anime/use-anime.ts`
- Modify: `src/lib/api/query-keys.ts`

**Interfaces:**
- Consumes: `getBundledAnimeMatch`, `resolveAnimeMatch`, `toMediaSummary`, `getAnimePage`, `AnimeFilters`, `AnimeSummary`, `MediaSummary`.
- Produces: `AnimeCardItem`, `mapAnimeCards()`, `dedupeAnimeCards()`, `useAnimeInfinite()`, `useAnimeRail()`.

```ts
export interface AnimeCardItem {
  anime: AnimeSummary;
  media: MediaSummary | null;
}

export interface MapAnimeCardsOptions {
  allowSearch: boolean;
  signal?: AbortSignal | undefined;
  maxSearches?: number | undefined;
}

export async function mapAnimeCards(
  items: AnimeSummary[],
  options: MapAnimeCardsOptions,
): Promise<AnimeCardItem[]>;

export function dedupeAnimeCards(cards: AnimeCardItem[]): AnimeCardItem[];

export interface AnimeCatalog {
  items: AnimeCardItem[];
  total: number;
  isLoading: boolean;
  isError: boolean;
  hasMore: boolean;
  isFetchingMore: boolean;
  nextPageError: Error | null;
  loadMore: () => void;
  retry: () => void;
}

export function useAnimeInfinite(filters: AnimeFilters, enabled: boolean): AnimeCatalog;
export function useAnimeRail(enabled?: boolean): MediaSummary[];
```

- [ ] **Step 1: Write the failing card test**

Create `src/lib/api/anilist/cards.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { frierenRaw, untitledRaw } from '@/test/fixtures/anilist';
import { dedupeAnimeCards, mapAnimeCards } from './cards';
import { mapAnime, toMediaSummary } from './mappers';
import type { AnimeSummary } from './types';

const toMedia = (anime: AnimeSummary) =>
  toMediaSummary(anime, { mediaType: 'tv', tmdbId: 209867 });

describe('anime card mapping', () => {
  it('maps bundled ids and leaves unknown ids unmapped without searching', async () => {
    const [frieren, unknown] = await mapAnimeCards(
      [mapAnime(frierenRaw), mapAnime(untitledRaw)],
      { allowSearch: false },
    );

    expect(frieren?.media).toMatchObject({ mediaType: 'tv', id: 209867 });
    expect(unknown?.media).toBeNull();
  });

  it('keeps the higher-popularity card when two entries hit one TMDB title', () => {
    const low = mapAnime({ ...frierenRaw, id: 2, popularity: 10 });
    const high = mapAnime({ ...frierenRaw, id: 3, popularity: 50 });
    const cards = [
      { anime: low, media: { ...toMedia(low), popularity: 10 } },
      { anime: high, media: { ...toMedia(high), popularity: 50 } },
    ];
    expect(dedupeAnimeCards(cards)).toHaveLength(1);
    expect(dedupeAnimeCards(cards)[0]?.anime.popularity).toBe(50);
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm exec vitest run src/lib/api/anilist/cards.test.ts`

Expected: FAIL with module-not-found.

- [ ] **Step 3: Implement `cards.ts`**

- `mapAnimeCards` walks items sequentially. For each: `const bundled = await getBundledAnimeMatch(anime.id);`
  - If bundled exists, use it.
  - Else if `allowSearch` and `searches < (maxSearches ?? 6)`, increment `searches` and call `resolveAnimeMatch(anime, { allowSearch: true, ...(signal ? { signal } : {}) })`.
  - If a match exists, `media = toMediaSummary(anime, match)`.
  - Push `{ anime, media }`.
- Return `dedupeAnimeCards(cards)`.
- `dedupeAnimeCards` keys mapped cards by `${media.mediaType}:${media.id}` and unmapped cards by `anilist:${anime.id}`; keep the higher `anime.popularity`; preserve insertion order.

- [ ] **Step 4: Run the card test to verify it passes**

Run: `pnpm exec vitest run src/lib/api/anilist/cards.test.ts`

Expected: PASS (2 tests).

- [ ] **Step 5: Add query keys**

In `src/lib/api/query-keys.ts`, import `AnimeFilters` as a type and add:

```ts
animeList: (filters: AnimeFilters, enabled: boolean) =>
  ['anime', 'list', filters, enabled] as const,
animeRail: (enabled: boolean) => ['anime', 'rail', enabled] as const,
```

- [ ] **Step 6: Implement `use-anime.ts`**

`useAnimeInfinite(filters, enabled)`:

- `useInfiniteQuery` with `queryKey: qk.animeList(filters, enabled)`.
- `queryFn: async ({ pageParam, signal }) => { const page = await getAnimePage({ ...filters, page: pageParam, perPage: 30 }, signal); return { pageInfo: page.pageInfo, cards: await mapAnimeCards(page.items, { allowSearch: enabled, signal }) }; }`.
- `initialPageParam: 1`.
- `getNextPageParam: (last) => (last.pageInfo.hasNextPage ? last.pageInfo.currentPage + 1 : undefined)`.
- `enabled`, `retry: false`, `staleTime: 30 * 60_000`, `gcTime: 24 * 60 * 60_000`.
- Flatten pages and dedupe across pages with a first-occurrence `Set` keyed the same way as `dedupeAnimeCards`; **do not** replace a visible card from an earlier page.
- `total` = first page's `pageInfo.total`.
- `loadMore` calls `fetchNextPage` when `hasNextPage` and not fetching; `retry` calls `refetch`.
- `nextPageError` is `query.error` only when `isFetchNextPageError`.

`useAnimeRail(enabled = true)`:

- `const { status, isLoading } = useSecretStatus(); const hasKey = status.tmdb && !isLoading;`
- `useQuery` with `queryKey: qk.animeRail(hasKey)`, `enabled: enabled && hasKey`, `retry: false`, `staleTime: 30 * 60_000`.
- `queryFn` fetches `{ page: 1, perPage: 24, sort: 'POPULARITY_DESC' }`, maps with `{ allowSearch: false }`, filters `media !== null`, dedupes, and slices to 12.
- Return `query.data ?? []`.

- [ ] **Step 7: Typecheck and commit**

Run: `pnpm typecheck`

```bash
git add src/lib/api/anilist/cards.ts src/lib/api/anilist/cards.test.ts src/features/anime/use-anime.ts src/lib/api/query-keys.ts
git commit -m "feat: map anime cards and add catalog hooks"
```

---

### Task 8: AniList-only card and info dialog

**Files:**
- Create: `src/features/anime/anime-fallback-card.tsx`
- Create: `src/features/anime/anime-fallback-card.test.tsx`
- Create: `src/features/anime/anime-info-dialog.tsx`
- Create: `src/features/anime/anime-info-dialog.test.tsx`

**Interfaces:**
- Consumes: `Artwork`, `initials`, `displayRating` or direct AniList score, `animeFormatLabel`, `Dialog`, `usePlatform`, `animeDisplayTitle`, `AnimeSummary`.
- Produces:

```ts
export interface AnimeFallbackCardProps {
  anime: AnimeSummary;
  onOpenInfo: () => void;
}
export function AnimeFallbackCard(props: AnimeFallbackCardProps): React.JSX.Element;

export interface AnimeInfoDialogProps {
  anime: AnimeSummary | null;
  onClose: () => void;
}
export function AnimeInfoDialog(props: AnimeInfoDialogProps): React.JSX.Element;
```

- [ ] **Step 1: Write the failing fallback-card test**

Create `src/features/anime/anime-fallback-card.test.tsx`:

```tsx
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { strings } from '@/lib/strings';
import { renderWithProviders } from '@/test/render';
import { mapAnime } from '@/lib/api/anilist/mappers';
import { frierenRaw } from '@/test/fixtures/anilist';
import { AnimeFallbackCard } from './anime-fallback-card';

describe('AnimeFallbackCard', () => {
  it('marks the card as AniList-only and opens the info dialog', async () => {
    const onOpenInfo = vi.fn();
    renderWithProviders(
      <AnimeFallbackCard anime={mapAnime(frierenRaw)} onOpenInfo={onOpenInfo} />,
    );

    expect(screen.getByText(strings.anime.notLinked)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Frieren/ }));
    expect(onOpenInfo).toHaveBeenCalledTimes(1);
  });
});
```

- [ ] **Step 2: Run it to verify it fails and implement the card**

Run: `pnpm exec vitest run src/features/anime/anime-fallback-card.test.tsx`

Expected: FAIL with module-not-found.

Implement a button card with the same poster geometry as `MediaCard`:

- `aspect-[2/3]` wrapper, `Artwork` with `anime.coverImage.extraLarge ?? anime.coverImage.large`, fallback initials.
- A badge with `strings.anime.notLinked` at the top start.
- Below: AniList score (`averageScore / 10`) with a star and `strings.title.anilist`, then year and `animeFormatLabel`.
- Title with `dir="auto"` and `line-clamp-2`.
- The whole card is a `<button type="button">`; `aria-label={`${strings.anime.notLinked}: ${animeDisplayTitle(anime)}`}` so the test can find it.

- [ ] **Step 3: Write the failing dialog test**

Create `src/features/anime/anime-info-dialog.test.tsx`:

```tsx
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { strings } from '@/lib/strings';
import { createTestPlatform, renderWithProviders } from '@/test/render';
import { mapAnime } from '@/lib/api/anilist/mappers';
import { frierenRaw } from '@/test/fixtures/anilist';
import { AnimeInfoDialog } from './anime-info-dialog';

describe('AnimeInfoDialog', () => {
  it('shows the AniList entry and opens its page', async () => {
    const platform = createTestPlatform();
    const openExternal = vi.fn(async () => undefined);
    platform.openExternal = openExternal;

    renderWithProviders(
      <AnimeInfoDialog anime={mapAnime(frierenRaw)} onClose={vi.fn()} />,
      { platform },
    );

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText(strings.anime.score)).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole('button', { name: strings.anime.openOnAniList }),
    );
    expect(openExternal).toHaveBeenCalledWith('https://anilist.co/anime/154587');
  });
});
```

- [ ] **Step 4: Run it to verify it fails and implement the dialog**

Run: `pnpm exec vitest run src/features/anime/anime-info-dialog.test.tsx`

Expected: FAIL with module-not-found.

Implement with the shared `Dialog`:

- `open={anime !== null}`, `onOpenChange={(open) => { if (!open) onClose(); }}`.
- Title `anime ? animeDisplayTitle(anime) : ''`; description `[formatLabel, season + year, episodes].filter(Boolean).join(' · ')`.
- Body: cover `Artwork`; score line with `strings.anime.score`; popularity; genres as plain text; `stripAniListHtml(anime.description)`; a paragraph with `strings.anime.notLinkedBody`; a `Button` with `ExternalLink` icon that calls:
  ```ts
  void platform.openExternal(`https://anilist.co/anime/${anime.id}`);
  ```
- Uses `usePlatform()` from `@/lib/platform/provider`.

- [ ] **Step 5: Run both tests and commit**

Run: `pnpm exec vitest run src/features/anime/anime-fallback-card.test.tsx src/features/anime/anime-info-dialog.test.tsx`

Expected: PASS.

```bash
git add src/features/anime/anime-fallback-card.tsx src/features/anime/anime-fallback-card.test.tsx src/features/anime/anime-info-dialog.tsx src/features/anime/anime-info-dialog.test.tsx
git commit -m "feat: add AniList-only anime dialog"
```

---

### Task 9: Anime grid, screen and no-key gate

**Files:**
- Create: `src/features/anime/anime-grid.tsx`
- Create: `src/features/anime/anime-screen.tsx`
- Create: `src/features/anime/anime-screen.test.tsx`
- Create: `src/routes/anime.tsx`

**Interfaces:**
- Consumes: `useAnimeInfinite`, `AnimeFilterBar`, `AnimeGrid`, `AnimeInfoDialog`, `useSecretStatus`, `useProgressList`, `progressPercent`, `PageHeader`, `EmptyState`, `Skeleton`, `Button`.
- Produces: `AnimeGrid` and `AnimeScreen`.

```ts
export interface AnimeGridProps {
  items: AnimeCardItem[];
  progress: Record<string, number>;
  onOpenInfo: (anime: AnimeSummary) => void;
}
export function AnimeGrid(props: AnimeGridProps): React.JSX.Element;
export function AnimeScreen(): React.JSX.Element;
```

- [ ] **Step 1: Write the failing screen test**

Create `src/features/anime/anime-screen.test.tsx` with 5 tests. Use `anilistPageResponse` from the fixture and `http.post` overrides.

Test 1 — mapped card:

```tsx
vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
server.use(http.post('https://graphql.anilist.co', () => HttpResponse.json(anilistPageResponse([frierenRaw]))));
renderWithProviders(<AnimeScreen />, {
  platform: createTestPlatform({ tmdbSource: 'builtin' }),
  route: '/anime',
});
expect(
  await screen.findByRole('heading', { level: 1, name: strings.anime.title }),
).toBeInTheDocument();
const card = await screen.findByRole('link', { name: /Frieren/ });
expect(card).toHaveAttribute('href', '/title/tv/209867');
```

Add a TMDB `/tv/209867` handler returning `{ id: 209867, name: 'Frieren', ... }` so the card's hover prefetch never reaches the real API.

Test 2 — filter URL state:

```tsx
function SearchProbe(): React.JSX.Element {
  const [params] = useSearchParams();
  return <span data-testid="query">{params.toString()}</span>;
}
renderWithProviders(<><AnimeScreen /><SearchProbe /></>, { route: '/anime' });
await userEvent.selectOptions(
  screen.getByLabelText(strings.anime.filters.sort),
  'TRENDING_DESC',
);
expect(screen.getByTestId('query').textContent).toContain('sort=TRENDING_DESC');
```

Test 3 — unmapped card opens dialog. Stub both TMDB search endpoints too, because a keyed screen runs the fallback search for an unknown id:

```tsx
server.use(
  http.post('https://graphql.anilist.co', () =>
    HttpResponse.json(anilistPageResponse([untitledRaw])),
  ),
  http.get('https://api.themoviedb.org/3/search/tv', () =>
    HttpResponse.json({ page: 1, total_pages: 1, total_results: 0, results: [] }),
  ),
  http.get('https://api.themoviedb.org/3/search/movie', () =>
    HttpResponse.json({ page: 1, total_pages: 1, total_results: 0, results: [] }),
  ),
);
render...
await userEvent.click(await screen.findByRole('button', { name: new RegExp(strings.anime.notLinked) }));
expect(await screen.findByRole('dialog')).toBeInTheDocument();
```

Test 4 — no key makes no AniList request:

```tsx
let calls = 0;
server.use(http.post('https://graphql.anilist.co', () => { calls += 1; return HttpResponse.json(anilistPageResponse([])); }));
renderWithProviders(<AnimeScreen />, { platform: createTestPlatform({ tmdbSource: 'none' }) });
expect(await screen.findByText(strings.anime.keyRequiredTitle)).toBeInTheDocument();
expect(calls).toBe(0);
```

Test 5 — error and retry:

```tsx
server.use(http.post('https://graphql.anilist.co', () => new HttpResponse(null, { status: 503 })));
render...
expect(await screen.findByText(strings.anime.errorTitle)).toBeInTheDocument();
expect(screen.getByRole('button', { name: strings.actions.retry })).toBeInTheDocument();
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm exec vitest run src/features/anime/anime-screen.test.tsx`

Expected: FAIL with module-not-found.

- [ ] **Step 3: Implement `AnimeGrid`**

- Same responsive grid classes as `MediaGrid`: `grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-7`.
- `role="list"`, `aria-label={strings.common.titles}`; each child `role="listitem"`.
- For `item.media`: `<MediaCard item={item.media} {...(percent === undefined ? {} : { progressPercent: percent })} />`, matching `MediaGrid` so `exactOptionalPropertyTypes` stays happy.
- For unmapped: `<AnimeFallbackCard anime={item.anime} onOpenInfo={() => onOpenInfo(item.anime)} />`.
- Keep the card key `${item.anime.id}`.

- [ ] **Step 4: Implement `AnimeScreen`**

Top-level:

- `const [params, setParams] = useSearchParams();`
- `const state = useMemo(() => readAnimeState(params), [params]);`
- `const commit = (next: AnimeState) => setParams(writeAnimeState(next), { replace: true });`
- `const update = (patch: Partial<AnimeState>) => commit({ ...state, ...patch });`
- `const filters = useMemo(() => toAnimeFilters(state), [state]);`
- `const status = useSecretStatus();`
- `const catalog = useAnimeInfinite(filters, status.status.tmdb && !status.isLoading);`
- `const progress = useProgressList();`
- `const progressMap = useMemo(...)` keyed by `${row.mediaType}:${row.tmdbId}` with `progressPercent`.
- `const [infoAnime, setInfoAnime] = useState<AnimeSummary | null>(null);`
- `const sentinelRef = useInfiniteScroll(catalog.loadMore, catalog.hasMore && !catalog.isFetchingMore);`

Render:

- Always `<section aria-label={strings.nav.anime} className="mx-auto w-full max-w-content">` and `<PageHeader title={strings.anime.title} description={strings.anime.description} actions={...} />`.
- If `status.isLoading` → skeleton grid.
- If `!status.status.tmdb` → the standard limited banner (`strings.home.limitedTitle` / `limitedBody` + a button to `/settings?tab=connections`), then `<EmptyState title={strings.anime.keyRequiredTitle} description={strings.anime.keyRequiredBody} actionLabel={strings.home.addKey} onAction={() => navigate('/settings?tab=connections')} />`. Do not render the filter bar or fetch AniList.
- Otherwise:
  - Header action: `<Button variant="secondary" size="sm" onClick={() => commit(thisSeasonState(new Date()))}>{strings.anime.thisSeason}</Button>`.
  - `<AnimeFilterBar state={state} onChange={update} onReset={() => commit(emptyAnimeState())} />`.
  - Results bar with `${catalog.total} ${strings.anime.results}` and the `strings.title.anilist` source label.
  - If `catalog.isError` → banner with `strings.anime.errorTitle`, `strings.anime.errorBody`, Retry button.
  - Else if `catalog.isLoading` → `Skeleton variant="card" count={12}`.
  - Else if items empty → a status block with `strings.anime.empty`.
  - Else `<AnimeGrid items={catalog.items} progress={progressMap} onOpenInfo={setInfoAnime} />`, the sentinel `<div ref={sentinelRef} aria-hidden="true" className="h-px" />`, and a load-more button when `hasMore`; show `nextPageError` with a retry.
  - Footer `<p className="mt-8 text-caption text-faint">{strings.anime.attribution}</p>`.
- `<AnimeInfoDialog anime={infoAnime} onClose={() => setInfoAnime(null)} />`.

Use `useNavigate` for the settings action.

- [ ] **Step 5: Run the screen test to verify it passes**

Run: `pnpm exec vitest run src/features/anime/anime-screen.test.tsx`

Expected: PASS (5 tests).

- [ ] **Step 6: Add the route file**

Create `src/routes/anime.tsx`:

```tsx
import { AnimeScreen } from '@/features/anime/anime-screen';

export default function AnimePage(): React.JSX.Element {
  return <AnimeScreen />;
}
```

- [ ] **Step 7: Format and commit**

Run: `pnpm exec prettier --write src/features/anime src/routes/anime.tsx`

```bash
git add src/features/anime/anime-grid.tsx src/features/anime/anime-screen.tsx src/features/anime/anime-screen.test.tsx src/routes/anime.tsx
git commit -m "feat: add the anime browse screen"
```

---

### Task 10: Route, navigation, start page and command palette

**Files:**
- Modify: `src/App.tsx`
- Modify: `src/components/layout/navigation.ts`
- Modify: `src/components/layout/command-palette.tsx`
- Modify: `src/components/layout/app-dock.test.tsx`
- Modify: `src/components/layout/command-palette.test.tsx`
- Modify: `src/lib/settings/schema.ts`
- Create: `src/components/layout/navigation.test.ts`

**Interfaces:**
- Consumes: `strings.nav.anime`, `strings.shortcuts.goAnime`.
- Produces: `/anime` route, nav item, start page option, palette action.

- [ ] **Step 1: Write the failing navigation test**

Create `src/components/layout/navigation.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { START_PAGES } from '@/lib/settings/schema';
import { strings } from '@/lib/strings';
import { primaryNav } from './navigation';

describe('anime navigation', () => {
  it('lists Anime in the primary navigation', () => {
    const anime = primaryNav().find((item) => item.to === '/anime');
    expect(anime?.label).toBe(strings.nav.anime);
  });

  it('offers Anime as a start page', () => {
    expect(START_PAGES.some(([path]) => path === '/anime')).toBe(true);
  });
});
```

- [ ] **Step 2: Run it to verify it fails and implement**

Run: `pnpm exec vitest run src/components/layout/navigation.test.ts`

Expected: FAIL.

- Add `{ to: '/anime', label: strings.nav.anime, icon: Sparkles }` between TV and Library in `primaryNav()`.
- Add `['/anime', 'Anime']` to `START_PAGES`.
- In `App.tsx`, add `const AnimePage = lazy(() => import('@/routes/anime'));` and `{ path: 'anime', element: route(<AnimePage />) }` under the shell children.
- In `command-palette.tsx`, add an action with `id: 'anime'`, `label: strings.shortcuts.goAnime`, `keywords: 'anime anilist'`, `icon: Sparkles`, `run: () => navigate('/anime')`.

- [ ] **Step 3: Update the dock and palette tests**

- In `src/components/layout/app-dock.test.tsx`, assert `within(menu).getByRole('menuitem', { name: strings.nav.anime })` exists in the compact menu test.
- In `src/components/layout/command-palette.test.tsx`, add:

```tsx
it('jumps to the anime section', async () => {
  openPalette();
  const user = userEvent.setup();
  renderWithProviders(
    <>
      <CommandPalette />
      <Routes>
        <Route path="/anime" element={<div>Anime destination</div>} />
      </Routes>
    </>,
  );
  await user.type(
    screen.getByRole('combobox', { name: strings.palette.placeholder }),
    'anime',
  );
  await user.click(await screen.findByRole('option', { name: new RegExp(strings.shortcuts.goAnime) }));
  expect(await screen.findByText('Anime destination')).toBeInTheDocument();
});
```

- [ ] **Step 4: Run the navigation and layout tests**

Run: `pnpm exec vitest run src/components/layout/navigation.test.ts src/components/layout/app-dock.test.tsx src/components/layout/command-palette.test.tsx`

Expected: PASS.

- [ ] **Step 5: Format and commit**

Run: `pnpm exec prettier --write src/App.tsx src/components/layout src/lib/settings/schema.ts`

```bash
git add src/App.tsx src/components/layout src/lib/settings/schema.ts
git commit -m "feat: add anime route and navigation"
```

---

### Task 11: Home popular-anime rail

**Files:**
- Modify: `src/routes/home.tsx`
- Modify: `src/routes/home.test.tsx`

**Interfaces:**
- Consumes: `useAnimeRail()`, `HomeRail`, `dedupeRails`.
- Produces: "Popular anime" rail when a TMDB key is configured.

- [ ] **Step 1: Write the failing home test**

Add to `src/routes/home.test.tsx`:

```tsx
it('shows a deduped Popular anime rail when a key is configured', async () => {
  vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
  catalogHandlers();
  server.use(
    http.post('https://graphql.anilist.co', () =>
      HttpResponse.json(anilistPageResponse([frierenRaw])),
    ),
    http.get('https://api.themoviedb.org/3/tv/209867', () =>
      HttpResponse.json({ id: 209867, name: 'Frieren', first_air_date: '2023-09-29' }),
    ),
  );

  renderWithProviders(<HomePage />, {
    platform: createTestPlatform({ tmdbSource: 'builtin' }),
  });

  expect(
    await screen.findByRole('heading', { level: 2, name: strings.home.popularAnime }),
  ).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /Frieren/ })).toHaveAttribute(
    'href',
    '/title/tv/209867',
  );
});

it('hides the anime rail without a TMDB key', async () => {
  catalogHandlers();
  renderWithProviders(<HomePage />, { platform: createTestPlatform({ tmdbSource: 'none' }) });

  await screen.findByRole('heading', { level: 1, name: strings.nav.home });
  expect(
    screen.queryByRole('heading', { level: 2, name: strings.home.popularAnime }),
  ).toBeNull();
});

it('keeps Home healthy when AniList is unavailable', async () => {
  vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
  catalogHandlers();
  server.use(
    http.post('https://graphql.anilist.co', () => new HttpResponse(null, { status: 503 })),
  );

  renderWithProviders(<HomePage />, {
    platform: createTestPlatform({ tmdbSource: 'builtin' }),
  });

  expect(
    await screen.findByRole('heading', { level: 1, name: strings.nav.home }),
  ).toBeInTheDocument();
  expect(
    await screen.findByRole('heading', { level: 2, name: strings.home.popularMovies }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole('heading', { level: 2, name: strings.home.popularAnime }),
  ).toBeNull();
});
```

Import `anilistPageResponse` and `frierenRaw` from `@/test/fixtures/anilist`.

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm exec vitest run src/routes/home.test.tsx`

Expected: FAIL because the anime rail is not rendered.

- [ ] **Step 3: Integrate the rail**

In `HomePage`:

- `const animeRail = useAnimeRail();`
- Build the rail input:
  ```ts
  const railsWithAnime = animeRail.length > 0
    ? [...rails, { title: strings.home.popularAnime, items: animeRail, seeAllTo: '/anime', isSample: false }]
    : rails;
  ```
- Pass `railsWithAnime` to `dedupeRails` instead of `rails`.
- Keep the generic rail rendering unchanged. The "Popular anime" rail gets the same `MediaCard` with `showSampleBadge={rail.isSample}` and the `/anime` See all link.
- `useAnimeRail` already hides itself when no key is configured, so no extra condition is needed.

- [ ] **Step 4: Run the home test to verify it passes**

Run: `pnpm exec vitest run src/routes/home.test.tsx`

Expected: PASS.

- [ ] **Step 5: Format and commit**

Run: `pnpm exec prettier --write src/routes/home.tsx src/routes/home.test.tsx`

```bash
git add src/routes/home.tsx src/routes/home.test.tsx
git commit -m "feat: add popular anime to Home"
```

---

### Task 12: Documentation and full gate

**Files:**
- Modify: `AGENTS.md`

**Interfaces:**
- Consumes: all previous tasks.
- Produces: a documented anime architecture and a green `pnpm check`.

- [ ] **Step 1: Document the anime section**

Add a bullet to the `Architecture` section of `AGENTS.md`:

> Anime discovery is AniList-backed (`src/lib/api/anilist`). A generated `src/data/anime-tmdb-map.json` (run `pnpm anime:map`, source `Fribb/anime-lists`) bridges AniList ids to TMDB; unknown ids fall back to a cached TMDB title search. Anime cards open normal `/title/{movie|tv}/{tmdbId}` pages, so the library, progress and playback stay TMDB-keyed. AniList queries are `isAdult: false`, cached for 30 minutes, and must stay in `EXEMPT_HOSTS` on mobile so provider headers never attach. Artwork is limited to `https://s4.anilist.co/`; `anilist.co` is in the external-link allowlist.

- [ ] **Step 2: Regenerate the map and check the output**

Run: `pnpm anime:map`

Expected: the script prints `mapped` and `bytes`, and `src/data/anime-tmdb-map.json` still contains `"154587":["tv",209867]`.

- [ ] **Step 3: Run the full gate**

Run: `pnpm check`

Expected: typecheck, Electron typecheck, ESLint with zero warnings, and Vitest all pass.

Run: `pnpm format:check`

If it fails, run `pnpm format` and re-run `pnpm format:check`.

- [ ] **Step 4: Manual smoke checks**

- `pnpm dev:web` → open `/#/anime`:
  - Popular sort renders cards; changing sort/format/status/season/year/genre updates the URL.
  - Search for `frieren`; open it and confirm the TMDB title page loads.
  - Add it to My List and confirm the AniList poster appears in `/library`.
  - Find an unmapped title (or temporarily use a fixture id) and confirm the dialog opens `anilist.co` in a new tab.
  - Set the app language to Arabic and confirm the controls mirror and the new copy is Arabic.
- `pnpm dev:desktop` → repeat the anime step; confirm the external link opens in the system browser.
- If an Android device is available: `pnpm mobile:android` → open Anime; confirm the list loads through the native bridge and no CORS error appears.

- [ ] **Step 5: Commit**

```bash
git add AGENTS.md src/data/anime-tmdb-map.json
git commit -m "docs: document AniList anime discovery"
```
