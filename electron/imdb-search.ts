import { BrowserWindow } from 'electron';
import { errors } from './errors';
import { log } from './log';
import { tmdbGet } from './tmdb';

/**
 * IMDb title search fallback. IMDb has no public search API, so a hidden,
 * sandboxed Chromium window reads the advanced search page and each result is
 * mapped back to a TMDB id. The renderer only ever receives normal summaries.
 *
 * Adult titles are included only when the caller opted in; IMDb's own search
 * hides them unless `adult=include` is set.
 */

type MediaType = 'movie' | 'tv';

interface SearchItem {
  id: number;
  mediaType: MediaType;
  title: string;
  overview: string;
  posterPath: string | null;
  backdropPath: string | null;
  year: string | null;
  voteAverage: number;
  voteCount: number;
  genreIds: number[];
  popularity: number;
  adult: boolean;
  imdbId: string;
}

interface RawSearchRow {
  imdbId: string;
  title: string;
  isTv: boolean;
}

interface TmdbFindItem {
  id?: number;
  title?: string | null;
  name?: string | null;
  overview?: string | null;
  poster_path?: string | null;
  backdrop_path?: string | null;
  release_date?: string | null;
  first_air_date?: string | null;
  vote_average?: number;
  vote_count?: number;
  genre_ids?: number[];
  popularity?: number;
  adult?: boolean;
  softcore?: boolean;
}

interface TmdbFindResponse {
  movie_results?: TmdbFindItem[];
  tv_results?: TmdbFindItem[];
}

interface SearchCacheEntry {
  fetchedAt: number;
  items: SearchItem[];
}

const SEARCH_BASE = 'https://www.imdb.com/search/title/';
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const IMDB_ID_PATTERN = /^tt[0-9]{7,10}$/;
const MAX_RESULTS = 30;
const TMDB_CONCURRENCY = 5;
const ROW_WAIT_ATTEMPTS = 20;
const ROW_WAIT_MS = 500;
const CACHE_TTL_MS = 10 * 60_000;
const CACHE_LIMIT = 50;

const cache = new Map<string, SearchCacheEntry>();
const inflight = new Map<string, Promise<SearchItem[]>>();
let searchQueue: Promise<unknown> = Promise.resolve();

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** One hidden window at a time keeps rapid searches from piling up. */
function serialize<T>(task: () => Promise<T>): Promise<T> {
  const run = searchQueue.then(
    () => task(),
    () => task(),
  );
  searchQueue = run.catch(() => undefined);
  return run;
}

function normalizedQuery(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const query = value.trim().replace(/\s+/g, ' ');
  const hasControl = [...query].some((char) => {
    const code = char.codePointAt(0) ?? 0;
    return code < 0x20 || code === 0x7f;
  });
  if (query.length === 0 || query.length > 100 || hasControl) return null;
  return query;
}

function normalizedLanguage(value: unknown): string {
  return typeof value === 'string' && /^[a-z]{2}(?:-[A-Z]{2})?$/.test(value) ? value : 'en-US';
}

function searchUrl(query: string, includeAdult: boolean): string {
  const url = new URL(SEARCH_BASE);
  url.searchParams.set('title', query);
  url.searchParams.set('title_type', 'feature,tv_series,tv_miniseries,tv_movie');
  url.searchParams.set('count', '50');
  url.searchParams.set('adult', includeAdult ? 'include' : 'exclude');
  return url.toString();
}

function createSearchWindow(): BrowserWindow {
  const window = new BrowserWindow({
    show: false,
    width: 1280,
    height: 900,
    webPreferences: {
      // Share the chart session so IMDb's cookies and consent state carry over.
      partition: 'imdb-chart',
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      backgroundThrottling: false,
    },
  });

  window.webContents.setUserAgent(USER_AGENT);
  window.webContents.setAudioMuted(true);
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('https://www.imdb.com/')) event.preventDefault();
  });
  window.webContents.on('will-attach-webview', (event) => event.preventDefault());
  window.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) =>
    callback(false),
  );
  window.webContents.session.setPermissionCheckHandler(() => false);
  return window;
}

async function loadSearchPage(window: BrowserWindow, url: string): Promise<void> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await Promise.race([
        window.loadURL(url),
        delay(15_000).then(() => {
          throw errors.network('IMDb search timed out');
        }),
      ]);
      return;
    } catch (error) {
      if (attempt === 1) throw error;
      await delay(1_200);
    }
  }
}

interface SearchState {
  rows: number;
  empty: boolean;
}

async function readSearchState(window: BrowserWindow): Promise<SearchState> {
  try {
    const result: unknown = await window.webContents.executeJavaScript(
      `(() => {
        const rows = document.querySelectorAll('li.ipc-metadata-list-summary-item').length;
        const text = document.body?.innerText ?? '';
        return { rows, text: text.slice(0, 4000) };
      })()`,
    );
    if (typeof result !== 'object' || result === null) return { rows: 0, empty: false };
    const record = result as Record<string, unknown>;
    const rows = typeof record.rows === 'number' ? record.rows : 0;
    const text = typeof record.text === 'string' ? record.text : '';
    return { rows, empty: /no results|no titles|0 titles/i.test(text) };
  } catch {
    return { rows: 0, empty: false };
  }
}

async function waitForSearch(window: BrowserWindow): Promise<void> {
  for (let attempt = 0; attempt < ROW_WAIT_ATTEMPTS; attempt += 1) {
    const state = await readSearchState(window);
    if (state.rows > 0 || state.empty) return;
    try {
      await window.webContents.executeJavaScript('window.scrollTo(0, document.body.scrollHeight);');
    } catch {
      // The renderer may still be navigating; keep waiting.
    }
    await delay(ROW_WAIT_MS);
  }
  throw errors.upstream('IMDb search results did not render in time');
}

const EXTRACT_SCRIPT = `(() => {
  const rows = Array.from(document.querySelectorAll('li.ipc-metadata-list-summary-item'));
  return rows.map((row) => {
    const link = row.querySelector('a.ipc-title-link-wrapper, a[href*="/title/tt"]');
    const href = link?.getAttribute('href') ?? '';
    const imdbId = (href.match(/tt[0-9]{7,10}/) ?? [])[0] ?? null;
    const rawTitle =
      row.querySelector('h3.ipc-title__text, h4.ipc-title__text')?.textContent?.trim() ??
      link?.textContent?.trim() ??
      '';
    return {
      imdbId,
      title: rawTitle.replace(/^[0-9]+\\.\\s*/, '').trim(),
      text: (row.innerText ?? '').slice(0, 600),
    };
  }).filter((row) => row.imdbId && row.title);
})()`;

function parseSearchRows(value: unknown): RawSearchRow[] {
  if (!Array.isArray(value)) return [];
  const rows: RawSearchRow[] = [];
  const seen = new Set<string>();

  for (const raw of value) {
    if (typeof raw !== 'object' || raw === null) continue;
    const record = raw as Record<string, unknown>;
    const imdbId = typeof record.imdbId === 'string' ? record.imdbId : '';
    const title = typeof record.title === 'string' ? record.title.trim() : '';
    const text = typeof record.text === 'string' ? record.text : '';
    if (!IMDB_ID_PATTERN.test(imdbId) || !title || seen.has(imdbId)) continue;
    seen.add(imdbId);
    rows.push({
      imdbId,
      title,
      isTv: /\bTV (?:Series|Mini Series|Movie|Special)\b/i.test(text),
    });
  }

  return rows;
}

function yearFrom(date: string | null | undefined): string | null {
  return date && /^[0-9]{4}/.test(date) ? date.slice(0, 4) : null;
}

function pickCandidate(
  raw: TmdbFindResponse,
  row: RawSearchRow,
  includeAdult: boolean,
): SearchItem | null {
  const candidates: { item: TmdbFindItem; mediaType: MediaType }[] = [];
  for (const item of raw.movie_results ?? []) candidates.push({ item, mediaType: 'movie' });
  for (const item of raw.tv_results ?? []) candidates.push({ item, mediaType: 'tv' });

  const eligible = candidates.filter(({ item }) => {
    if (typeof item.id !== 'number') return false;
    const animated = (item.genre_ids ?? []).includes(16);
    // Keep adult animation, but never surface live-action adult/softcore titles.
    if (!animated && (item.adult === true || item.softcore === true)) return false;
    return includeAdult || item.adult !== true;
  });
  const preferred =
    eligible.find(({ mediaType }) => mediaType === (row.isTv ? 'tv' : 'movie')) ?? eligible[0];
  if (!preferred) return null;

  const item = preferred.item;
  if (typeof item.id !== 'number') return null;
  const title = item.title ?? item.name ?? row.title;
  if (!title) return null;
  const releaseDate = item.release_date ?? item.first_air_date ?? null;

  return {
    id: item.id,
    mediaType: preferred.mediaType,
    title,
    overview: item.overview ?? '',
    posterPath: item.poster_path ?? null,
    backdropPath: item.backdrop_path ?? null,
    year: yearFrom(releaseDate),
    voteAverage: item.vote_average ?? 0,
    voteCount: item.vote_count ?? 0,
    genreIds: item.genre_ids ?? [],
    popularity: item.popularity ?? 0,
    adult: item.adult === true,
    imdbId: row.imdbId,
  };
}

async function mapRows(
  rows: RawSearchRow[],
  includeAdult: boolean,
  language: string,
): Promise<SearchItem[]> {
  const pageRows = rows.slice(0, MAX_RESULTS);
  const items: (SearchItem | null)[] = new Array(pageRows.length).fill(null);
  let index = 0;

  async function worker(): Promise<void> {
    while (index < pageRows.length) {
      const current = index;
      index += 1;
      const row = pageRows[current];
      if (!row) continue;
      try {
        const raw = (await tmdbGet(`/find/${row.imdbId}`, {
          external_source: 'imdb_id',
          language,
          ...(includeAdult ? { include_adult: 'true' } : {}),
        })) as TmdbFindResponse;
        items[current] = pickCandidate(raw, row, includeAdult);
      } catch (error) {
        log.debug(`IMDb search mapping failed for ${row.imdbId}`, error);
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(TMDB_CONCURRENCY, pageRows.length) }, () => worker()),
  );

  const seen = new Set<string>();
  const result: SearchItem[] = [];
  for (const item of items) {
    if (!item) continue;
    const key = `${item.mediaType}:${item.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }
  return result;
}

async function scrapeSearch(query: string, includeAdult: boolean): Promise<RawSearchRow[]> {
  const window = createSearchWindow();
  try {
    await loadSearchPage(window, searchUrl(query, includeAdult));
    await waitForSearch(window);
    const rawRows = await window.webContents.executeJavaScript(EXTRACT_SCRIPT, true);
    return parseSearchRows(rawRows);
  } finally {
    window.destroy();
  }
}

function pruneCache(now: number): void {
  for (const [key, entry] of cache) {
    if (now - entry.fetchedAt > CACHE_TTL_MS) cache.delete(key);
  }
  while (cache.size > CACHE_LIMIT) {
    const oldest = cache.keys().next().value;
    if (typeof oldest !== 'string') break;
    cache.delete(oldest);
  }
}

/** Search IMDb and return TMDB summaries; unavailable or failed searches are empty. */
export async function imdbSearch(
  rawQuery: unknown,
  rawIncludeAdult: unknown,
  rawLanguage: unknown,
): Promise<SearchItem[]> {
  const query = normalizedQuery(rawQuery);
  if (!query) return [];
  const includeAdult = rawIncludeAdult === true;
  const language = normalizedLanguage(rawLanguage);
  const key = `${includeAdult ? 'adult' : 'safe'}:${language}:${query.toLowerCase()}`;
  const now = Date.now();

  const cached = cache.get(key);
  if (cached && now - cached.fetchedAt <= CACHE_TTL_MS) return cached.items;

  const pending = inflight.get(key);
  if (pending) return pending;

  const promise = serialize(async () => {
    try {
      const rows = await scrapeSearch(query, includeAdult);
      const items = rows.length === 0 ? [] : await mapRows(rows, includeAdult, language);
      cache.set(key, { fetchedAt: Date.now(), items });
      pruneCache(Date.now());
      return items;
    } catch (error) {
      log.warn('IMDb search failed', error);
      return [];
    }
  }).finally(() => {
    inflight.delete(key);
  });

  inflight.set(key, promise);
  return promise;
}
