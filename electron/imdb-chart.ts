import { app, BrowserWindow } from 'electron';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { errors } from './errors';
import { log } from './log';
import { tmdbGet } from './tmdb';

/**
 * IMDb's advanced title search exposes the MovieMeter/TVMeter order in pages
 * of 250, so the catalog can continue past the 100-title chart pages. A hidden
 * sandboxed Chromium window reads the rows, then TMDB supplies artwork/genres.
 * Results are cached per page; the official Meters bulk snapshot can replace
 * this scraper later without changing the renderer contract.
 */

type MediaType = 'movie' | 'tv';

const SEARCH_BASE = 'https://www.imdb.com/search/title/';
const PAGE_SIZE = 250;
const MAX_PAGE = 20;
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const CACHE_TTL_MS = 12 * 60 * 60_000;
const ROW_WAIT_ATTEMPTS = 40;
const ROW_WAIT_MS = 500;
const TMDB_CONCURRENCY = 6;
const IMDB_ID_PATTERN = /^tt[0-9]{7,10}$/;

function searchUrl(mediaType: MediaType): string {
  const titleType = mediaType === 'movie' ? 'feature' : 'tv_series,tv_miniseries';
  // IMDb's current search ignores `start` and appends rows with its "more"
  // button, so pagination is done by expanding the page in 250-row chunks.
  return `${SEARCH_BASE}?title_type=${titleType}&sort=moviemeter,asc&count=${PAGE_SIZE}`;
}

interface RawChartRow {
  imdbId: string;
  title: string;
  rank: number;
  rating: number | null;
  votes: number;
  year: string | null;
  runtimeMinutes: number | null;
}

interface ChartItem {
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
  isSample: false;
  imdbId: string;
  imdbRating: number | null;
  imdbVoteCount: number;
  imdbRank: number;
  releaseDate: string | null;
  runtimeMinutes: number | null;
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
}

interface TmdbFindResponse {
  movie_results?: TmdbFindItem[];
  tv_results?: TmdbFindItem[];
}

interface ChartCachePage {
  fetchedAt: number;
  items: ChartItem[];
  hasMore: boolean;
}

interface ChartCacheEntry {
  pages: Record<string, ChartCachePage>;
}

interface ChartCacheFile {
  version: 4;
  movie?: ChartCacheEntry;
  tv?: ChartCacheEntry;
}

export interface ImdbChartResult {
  items: ChartItem[];
  fetchedAt: number | null;
  source: 'imdb' | 'none';
  page: number;
  hasMore: boolean;
}

let cache: ChartCacheFile | null = null;
const inflight = new Map<string, Promise<ImdbChartResult>>();

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function cachePath(): string {
  return join(app.getPath('userData'), 'imdb-chart-cache.json');
}

function emptyCache(): ChartCacheFile {
  return { version: 4 };
}

function loadCache(): ChartCacheFile {
  if (cache) return cache;
  try {
    const parsed: unknown = JSON.parse(readFileSync(cachePath(), 'utf8'));
    if (typeof parsed === 'object' && parsed !== null && (parsed as ChartCacheFile).version === 4) {
      cache = parsed as ChartCacheFile;
    } else {
      cache = emptyCache();
    }
  } catch {
    cache = emptyCache();
  }
  return cache;
}

function prunePages(entry: ChartCacheEntry | undefined, now: number): void {
  if (!entry) return;
  for (const [key, page] of Object.entries(entry.pages)) {
    if (now - page.fetchedAt > CACHE_TTL_MS) delete entry.pages[key];
  }
}

function persistCache(): void {
  if (!cache) return;
  const now = Date.now();
  prunePages(cache.movie, now);
  prunePages(cache.tv, now);
  try {
    mkdirSync(app.getPath('userData'), { recursive: true });
    writeFileSync(cachePath(), JSON.stringify(cache), { encoding: 'utf8', mode: 0o600 });
  } catch {
    // Chart caching is best-effort.
  }
}

function parseVotes(value: string): number {
  const match = value.replace(/,/g, '').match(/([0-9.]+)\s*([KMB])?/i);
  if (!match) return 0;
  const amount = Number(match[1]);
  if (!Number.isFinite(amount)) return 0;
  const suffix = match[2]?.toUpperCase();
  const multiplier = suffix === 'K' ? 1_000 : suffix === 'M' ? 1_000_000 : suffix === 'B' ? 1e9 : 1;
  return Math.round(amount * multiplier);
}

function parseRuntimeMinutes(value: string | null): number | null {
  if (!value) return null;
  const hours = value.match(/([0-9]+)h/);
  const minutes = value.match(/([0-9]+)m/);
  const total = (hours ? Number(hours[1]) * 60 : 0) + (minutes ? Number(minutes[1]) : 0);
  return total > 0 ? total : null;
}

function parseChartRows(value: unknown): RawChartRow[] {
  if (!Array.isArray(value)) return [];
  const rows: RawChartRow[] = [];

  value.forEach((raw, index) => {
    if (typeof raw !== 'object' || raw === null) return;
    const row = raw as Record<string, unknown>;
    const imdbId = typeof row.imdbId === 'string' ? row.imdbId : '';
    const title = typeof row.title === 'string' ? row.title.trim() : '';
    if (!IMDB_ID_PATTERN.test(imdbId) || !title) return;

    const meta = Array.isArray(row.meta)
      ? row.meta.filter((entry): entry is string => typeof entry === 'string')
      : [];
    const rank = typeof row.rank === 'number' ? row.rank : index + 1;
    const ratingText = typeof row.ratingText === 'string' ? row.ratingText : '';
    const ratingValue = Number(ratingText.replace(',', '.'));
    const exactRating = typeof row.exactRating === 'number' ? row.exactRating : null;
    const votesText = typeof row.votesText === 'string' ? row.votesText : '';
    const exactVotes = typeof row.exactVotes === 'number' ? row.exactVotes : null;
    const runtimeText = meta.find((entry) => /^[0-9]+[hm]/.test(entry)) ?? null;
    const runtimeSeconds = typeof row.runtimeSeconds === 'number' ? row.runtimeSeconds : null;

    rows.push({
      imdbId,
      title,
      rank,
      rating: Number.isFinite(ratingValue) && ratingValue > 0 ? ratingValue : exactRating,
      votes: exactVotes ?? parseVotes(votesText),
      year: meta.find((entry) => /^[0-9]{4}$/.test(entry)) ?? null,
      runtimeMinutes:
        runtimeSeconds && runtimeSeconds > 0
          ? Math.round(runtimeSeconds / 60)
          : parseRuntimeMinutes(runtimeText),
    });
  });

  return rows;
}

const EXTRACT_SCRIPT = `(() => {
  const details = new Map();
  const nextText = document.getElementById('__NEXT_DATA__')?.textContent;
  if (nextText) {
    try {
      const stack = [JSON.parse(nextText)];
      while (stack.length) {
        const value = stack.pop();
        if (!value || typeof value !== 'object') continue;
        if (Array.isArray(value)) {
          for (const entry of value) stack.push(entry);
          continue;
        }
        if (
          typeof value.id === 'string' &&
          value.id.startsWith('tt') &&
          value.titleText?.text
        ) {
          const existing = details.get(value.id) ?? {};
          details.set(value.id, {
            runtimeSeconds: existing.runtimeSeconds ?? value.runtime?.seconds ?? null,
            voteCount: existing.voteCount ?? value.ratingsSummary?.voteCount ?? null,
            rating: existing.rating ?? value.ratingsSummary?.aggregateRating ?? null,
          });
        }
        for (const entry of Object.values(value)) stack.push(entry);
      }
    } catch {
      // The hydration blob is optional; DOM data still works without it.
    }
  }

  const rows = Array.from(document.querySelectorAll('li.ipc-metadata-list-summary-item'));
  return rows.map((row, index) => {
    const link = row.querySelector('a.ipc-title-link-wrapper, a[href*="/title/tt"]');
    const href = link?.getAttribute('href') ?? '';
    const imdbId = (href.match(/tt[0-9]{7,10}/) ?? [])[0] ?? null;
    const rawTitle =
      row.querySelector('h3.ipc-title__text, h4.ipc-title__text')?.textContent?.trim() ?? '';
    const rankMatch = rawTitle.match(/^([0-9]+)\\.\\s*/);
    const rank = rankMatch ? Number(rankMatch[1]) : null;
    const title = rawTitle.replace(/^[0-9]+\\.\\s*/, '').trim();
    const ratingText =
      row.querySelector('.ipc-rating-star--rating')?.textContent?.trim() ?? '';
    const votesText =
      row.querySelector('.ipc-rating-star--voteCount')?.textContent?.trim() ?? '';
    const meta = Array.from(
      row.querySelectorAll(
        '.dli-title-metadata-item, .cli-title-metadata li, .cli-title-metadata span',
      ),
    )
      .map((node) => node.textContent?.trim() ?? '')
      .filter(Boolean);
    const exact = imdbId ? details.get(imdbId) : null;
    return {
      imdbId,
      title,
      rank,
      ratingText,
      votesText,
      meta,
      index,
      exactVotes: exact?.voteCount ?? null,
      exactRating: exact?.rating ?? null,
      runtimeSeconds: exact?.runtimeSeconds ?? null,
    };
  });
})()`;

function createChartWindow(): BrowserWindow {
  const window = new BrowserWindow({
    show: false,
    width: 1280,
    height: 900,
    webPreferences: {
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

async function rowCount(window: BrowserWindow): Promise<number> {
  try {
    const count = await window.webContents.executeJavaScript(
      'document.querySelectorAll("li.ipc-metadata-list-summary-item").length',
    );
    return typeof count === 'number' ? count : 0;
  } catch {
    return 0;
  }
}

async function waitForRowCount(window: BrowserWindow, target: number): Promise<number> {
  let count = 0;

  for (let attempt = 0; attempt < ROW_WAIT_ATTEMPTS; attempt += 1) {
    count = await rowCount(window);
    if (count >= target) return count;
    // Results also lazy-render as the page scrolls.
    try {
      await window.webContents.executeJavaScript('window.scrollTo(0, document.body.scrollHeight);');
    } catch {
      // The renderer may still be navigating; keep waiting.
    }
    await delay(ROW_WAIT_MS);
  }

  if (count >= 20) return count;
  throw errors.upstream('IMDb search results did not render in time');
}

async function clickMore(window: BrowserWindow): Promise<boolean> {
  try {
    return Boolean(
      await window.webContents.executeJavaScript(
        `(() => {
          const button = document.querySelector(
            '[data-testid="search-pagination"] button.ipc-see-more__button',
          );
          if (!button) return false;
          button.click();
          return true;
        })()`,
      ),
    );
  } catch {
    return false;
  }
}

async function loadChartPage(window: BrowserWindow, url: string): Promise<void> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await Promise.race([
        window.loadURL(url),
        delay(25_000).then(() => {
          throw errors.network('IMDb search timed out');
        }),
      ]);
      return;
    } catch (error) {
      if (attempt === 1) throw error;
      // IMDb occasionally rejects a cold load; one retry handles it.
      await delay(1_500);
    }
  }
}

async function scrapeChart(
  mediaType: MediaType,
  page: number,
): Promise<{ items: ChartItem[]; hasMore: boolean }> {
  const window = createChartWindow();
  try {
    await loadChartPage(window, searchUrl(mediaType));
    await waitForRowCount(window, PAGE_SIZE);

    // IMDb loads more rows with a "250 more" button; click until this page's
    // slice is present.
    for (let step = 1; step < page; step += 1) {
      const target = PAGE_SIZE * (step + 1);
      if ((await rowCount(window)) >= target) continue;
      if (!(await clickMore(window))) break;
      const count = await waitForRowCount(window, target);
      if (count < target) break;
    }

    const rawRows = await window.webContents.executeJavaScript(EXTRACT_SCRIPT, true);
    const rows = parseChartRows(rawRows);
    if (rows.length === 0) throw errors.upstream('IMDb search returned no rows');

    const start = (page - 1) * PAGE_SIZE;
    const pageRows = rows.slice(start, start + PAGE_SIZE);
    if (pageRows.length === 0 && page > 1) {
      return { items: [], hasMore: false };
    }
    if (pageRows.length === 0) throw errors.upstream('IMDb search returned no rows');

    const items = await Promise.race([
      mapChartRows(pageRows, mediaType),
      delay(30_000).then(() => {
        throw errors.network('IMDb result mapping timed out');
      }),
    ]);
    if (items.length === 0) throw errors.upstream('IMDb results could not be matched to TMDB');
    return {
      items,
      hasMore: pageRows.length >= PAGE_SIZE && page < MAX_PAGE,
    };
  } finally {
    window.destroy();
  }
}

function yearFrom(date: string | null | undefined): string | null {
  return date && /^[0-9]{4}/.test(date) ? date.slice(0, 4) : null;
}

async function mapChartRow(row: RawChartRow, mediaType: MediaType): Promise<ChartItem | null> {
  try {
    const raw = (await tmdbGet(`/find/${row.imdbId}`, {
      external_source: 'imdb_id',
    })) as TmdbFindResponse;
    const candidate = mediaType === 'movie' ? raw.movie_results?.[0] : raw.tv_results?.[0];
    if (!candidate || typeof candidate.id !== 'number' || candidate.adult === true) return null;

    const title = candidate.title ?? candidate.name ?? row.title;
    const releaseDate = candidate.release_date ?? candidate.first_air_date ?? null;
    return {
      id: candidate.id,
      mediaType,
      title,
      overview: candidate.overview ?? '',
      posterPath: candidate.poster_path ?? null,
      backdropPath: candidate.backdrop_path ?? null,
      year: yearFrom(releaseDate) ?? row.year,
      voteAverage: candidate.vote_average ?? 0,
      voteCount: candidate.vote_count ?? 0,
      genreIds: candidate.genre_ids ?? [],
      popularity: candidate.popularity ?? 0,
      adult: false,
      isSample: false,
      imdbId: row.imdbId,
      imdbRating: row.rating,
      imdbVoteCount: row.votes,
      imdbRank: row.rank,
      releaseDate,
      runtimeMinutes: row.runtimeMinutes,
    };
  } catch (error) {
    log.debug(`IMDb mapping failed for ${row.imdbId}`, error);
    return null;
  }
}

async function mapChartRows(rows: RawChartRow[], mediaType: MediaType): Promise<ChartItem[]> {
  const items: (ChartItem | null)[] = new Array(rows.length).fill(null);
  let index = 0;

  async function worker(): Promise<void> {
    while (index < rows.length) {
      const current = index;
      index += 1;
      const row = rows[current];
      if (!row) continue;
      items[current] = await mapChartRow(row, mediaType);
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(TMDB_CONCURRENCY, rows.length) }, () => worker()),
  );
  return items.filter((item): item is ChartItem => item !== null);
}

export async function imdbChart(rawType: unknown, rawPage: unknown): Promise<ImdbChartResult> {
  const mediaType: MediaType = rawType === 'tv' ? 'tv' : 'movie';
  const pageValue = Number(rawPage);
  const page =
    Number.isInteger(pageValue) && pageValue >= 1 && pageValue <= MAX_PAGE ? pageValue : 1;
  const store = loadCache();
  const entry = store[mediaType] ?? { pages: {} };
  store[mediaType] = entry;
  const cached = entry.pages[String(page)];
  const now = Date.now();

  if (cached && now - cached.fetchedAt <= CACHE_TTL_MS) {
    return {
      items: cached.items,
      fetchedAt: cached.fetchedAt,
      source: 'imdb',
      page,
      hasMore: cached.hasMore,
    };
  }

  const key = `${mediaType}:${page}`;
  const existing = inflight.get(key);
  if (existing) return existing;

  const promise = scrapeChart(mediaType, page)
    .then(({ items, hasMore }) => {
      const fetchedAt = Date.now();
      entry.pages[String(page)] = { fetchedAt, items, hasMore };
      persistCache();
      return { items, fetchedAt, source: 'imdb' as const, page, hasMore };
    })
    .catch((error: unknown) => {
      log.warn(`IMDb ${mediaType} page ${page} failed`, error);
      if (cached) {
        return {
          items: cached.items,
          fetchedAt: cached.fetchedAt,
          source: 'imdb' as const,
          page,
          hasMore: cached.hasMore,
        };
      }
      throw errors.upstream('IMDb search is unavailable');
    })
    .finally(() => {
      inflight.delete(key);
    });

  inflight.set(key, promise);
  return promise;
}
