import { BrowserWindow } from 'electron';
import { errors } from './errors';
import { log } from './log';
import { tmdbGet } from './tmdb';

/**
 * IMDb's own "More like this" list. The list is embedded in the title page's
 * Next.js payload, including for adult titles where IMDb hides the section on
 * screen, so a hidden sandboxed window reads the payload and each result is
 * mapped back to a TMDB summary. The renderer only ever receives summaries.
 */

type MediaType = 'movie' | 'tv';

interface RawRelatedRow {
  imdbId: string;
  title: string;
  isTv: boolean;
  year: string | null;
  rating: number | null;
  votes: number;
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
  original_language?: string | null;
  adult?: boolean;
  softcore?: boolean;
}

interface TmdbFindResponse {
  movie_results?: TmdbFindItem[];
  tv_results?: TmdbFindItem[];
}

interface RelatedCacheEntry {
  fetchedAt: number;
  items: RelatedItem[];
}

interface RelatedItem {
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
  originalLanguage: string | null;
  imdbId: string;
  imdbRating: number | null;
  imdbVoteCount: number;
}

const TITLE_BASE = 'https://www.imdb.com/title/';
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const IMDB_ID_PATTERN = /^tt[0-9]{7,10}$/;
const TMDB_CONCURRENCY = 5;
const NEXT_DATA_WAIT_ATTEMPTS = 12;
const NEXT_DATA_WAIT_MS = 400;
const CACHE_TTL_MS = 6 * 60 * 60_000;
const CACHE_LIMIT = 100;

const cache = new Map<string, RelatedCacheEntry>();
const inflight = new Map<string, Promise<RelatedItem[]>>();
let relatedQueue: Promise<unknown> = Promise.resolve();

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** One hidden window at a time keeps title loads from piling up. */
function serialize<T>(task: () => Promise<T>): Promise<T> {
  const run = relatedQueue.then(
    () => task(),
    () => task(),
  );
  relatedQueue = run.catch(() => undefined);
  return run;
}

function normalizedLanguage(value: unknown): string {
  return typeof value === 'string' && /^[a-z]{2}(?:-[A-Z]{2})?$/.test(value) ? value : 'en-US';
}

function normalizedImdbId(value: unknown): string | null {
  return typeof value === 'string' && IMDB_ID_PATTERN.test(value) ? value : null;
}

function isTvTitleType(value: unknown): boolean {
  return typeof value === 'string' && value.startsWith('tv');
}

function createTitleWindow(): BrowserWindow {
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

async function loadTitlePage(window: BrowserWindow, url: string): Promise<void> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await Promise.race([
        window.loadURL(url),
        delay(20_000).then(() => {
          throw errors.network('IMDb title page timed out');
        }),
      ]);
      return;
    } catch (error) {
      if (attempt === 1) throw error;
      await delay(1_200);
    }
  }
}

async function waitForNextData(window: BrowserWindow): Promise<boolean> {
  for (let attempt = 0; attempt < NEXT_DATA_WAIT_ATTEMPTS; attempt += 1) {
    try {
      const present = await window.webContents.executeJavaScript(
        `Boolean(document.getElementById('__NEXT_DATA__')?.textContent)`,
      );
      if (present === true) return true;
    } catch {
      // The renderer may still be navigating; keep waiting.
    }
    await delay(NEXT_DATA_WAIT_MS);
  }
  return false;
}

const EXTRACT_SCRIPT = `(() => {
  const text = document.getElementById('__NEXT_DATA__')?.textContent;
  if (!text) return null;
  try {
    const data = JSON.parse(text);
    const list = data?.props?.pageProps?.mainColumnData?.moreLikeThisTitles;
    const edges = Array.isArray(list?.edges) ? list.edges : [];
    return edges.map((edge) => {
      const node = edge?.node ?? {};
      return {
        imdbId: typeof node.id === 'string' ? node.id : null,
        title: node.titleText?.text ?? null,
        titleType: node.titleType?.id ?? null,
        year: typeof node.releaseYear?.year === 'number' ? String(node.releaseYear.year) : null,
        rating: typeof node.ratingsSummary?.aggregateRating === 'number'
          ? node.ratingsSummary.aggregateRating
          : null,
        votes: typeof node.ratingsSummary?.voteCount === 'number'
          ? node.ratingsSummary.voteCount
          : null,
      };
    });
  } catch {
    return null;
  }
})()`;

function parseRows(value: unknown): RawRelatedRow[] {
  if (!Array.isArray(value)) return [];
  const rows: RawRelatedRow[] = [];
  const seen = new Set<string>();

  for (const raw of value) {
    if (typeof raw !== 'object' || raw === null) continue;
    const record = raw as Record<string, unknown>;
    const imdbId = typeof record.imdbId === 'string' ? record.imdbId : '';
    const title = typeof record.title === 'string' ? record.title.trim() : '';
    if (!IMDB_ID_PATTERN.test(imdbId) || !title || seen.has(imdbId)) continue;
    seen.add(imdbId);
    rows.push({
      imdbId,
      title,
      isTv: isTvTitleType(record.titleType),
      year: typeof record.year === 'string' && /^[0-9]{4}$/.test(record.year) ? record.year : null,
      rating: typeof record.rating === 'number' && record.rating > 0 ? record.rating : null,
      votes: typeof record.votes === 'number' && record.votes > 0 ? record.votes : 0,
    });
  }

  return rows;
}

function yearFrom(date: string | null | undefined): string | null {
  return date && /^[0-9]{4}/.test(date) ? date.slice(0, 4) : null;
}

function pickCandidate(
  raw: TmdbFindResponse,
  row: RawRelatedRow,
  includeAdult: boolean,
): RelatedItem | null {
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
    year: yearFrom(releaseDate) ?? row.year,
    voteAverage: item.vote_average ?? 0,
    voteCount: item.vote_count ?? 0,
    genreIds: item.genre_ids ?? [],
    popularity: item.popularity ?? 0,
    adult: item.adult === true,
    originalLanguage: item.original_language ?? null,
    imdbId: row.imdbId,
    imdbRating: row.rating,
    imdbVoteCount: row.votes,
  };
}

async function mapRows(
  rows: RawRelatedRow[],
  includeAdult: boolean,
  language: string,
): Promise<RelatedItem[]> {
  const items: (RelatedItem | null)[] = new Array(rows.length).fill(null);
  let index = 0;

  async function worker(): Promise<void> {
    while (index < rows.length) {
      const current = index;
      index += 1;
      const row = rows[current];
      if (!row) continue;
      try {
        const raw = (await tmdbGet(`/find/${row.imdbId}`, {
          external_source: 'imdb_id',
          language,
          ...(includeAdult ? { include_adult: 'true' } : {}),
        })) as TmdbFindResponse;
        items[current] = pickCandidate(raw, row, includeAdult);
      } catch (error) {
        log.debug(`IMDb More like this mapping failed for ${row.imdbId}`, error);
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(TMDB_CONCURRENCY, rows.length) }, () => worker()),
  );

  const seen = new Set<string>();
  const result: RelatedItem[] = [];
  for (const item of items) {
    if (!item) continue;
    const key = `${item.mediaType}:${item.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }
  return result;
}

async function scrapeRelated(imdbId: string): Promise<RawRelatedRow[]> {
  const window = createTitleWindow();
  try {
    await loadTitlePage(window, `${TITLE_BASE}${imdbId}/`);
    if (!(await waitForNextData(window))) {
      throw errors.upstream('IMDb title page did not render in time');
    }
    const rawRows = await window.webContents.executeJavaScript(EXTRACT_SCRIPT, true);
    return parseRows(rawRows);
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

/** IMDb's "More like this" for one title, mapped to TMDB summaries. */
export async function imdbRelated(
  rawImdbId: unknown,
  rawIncludeAdult: unknown,
  rawLanguage: unknown,
): Promise<RelatedItem[]> {
  const imdbId = normalizedImdbId(rawImdbId);
  if (!imdbId) return [];
  const includeAdult = rawIncludeAdult === true;
  const language = normalizedLanguage(rawLanguage);
  const key = `${includeAdult ? 'adult' : 'safe'}:${language}:${imdbId}`;
  const now = Date.now();

  const cached = cache.get(key);
  if (cached && now - cached.fetchedAt <= CACHE_TTL_MS) return cached.items;

  const pending = inflight.get(key);
  if (pending) return pending;

  const promise = serialize(async () => {
    try {
      const rows = (await scrapeRelated(imdbId)).filter((row) => row.imdbId !== imdbId);
      const items = rows.length === 0 ? [] : await mapRows(rows, includeAdult, language);
      cache.set(key, { fetchedAt: Date.now(), items });
      pruneCache(Date.now());
      return items;
    } catch (error) {
      log.warn(`IMDb More like this failed for ${imdbId}`, error);
      return [];
    }
  }).finally(() => {
    inflight.delete(key);
  });

  inflight.set(key, promise);
  return promise;
}
