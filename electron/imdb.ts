import { app } from 'electron';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { signAwsRequest } from './aws-sign';
import { builtinImdbCredentials } from './env';
import { errors } from './errors';
import { log } from './log';
import { tmdbGet } from './tmdb';

/**
 * Optional official IMDb ratings through the Graph API on AWS Data Exchange.
 * Credentials live only in the main process. The renderer sends TMDB ids and
 * receives a tiny rating map, so it never sees AWS keys or signed requests.
 */

const ENDPOINT = 'https://api-fulfill.dataexchange.us-east-1.amazonaws.com/v1';
const REGION = 'us-east-1';
const SERVICE = 'dataexchange';
const ID_TTL_MS = 30 * 24 * 60 * 60_000;
const ID_MISS_TTL_MS = 24 * 60 * 60_000;
const RATING_TTL_MS = 7 * 24 * 60 * 60_000;
const MAX_ITEMS = 100;
const MAX_CACHE_ENTRIES = 5_000;
const ID_PATTERN = /^tt\d{7,10}$/;

interface ImdbCredentials {
  apiKey: string;
  dataSetId: string;
  revisionId: string;
  assetId: string;
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken: string;
}

interface ImdbRatingRequest {
  mediaType: 'movie' | 'tv';
  tmdbId: number;
  imdbId?: string;
}

interface ImdbRatingValue {
  rating: number;
  votes: number;
  imdbId: string | null;
}

interface IdCacheEntry {
  imdbId: string | null;
  fetchedAt: number;
}

interface RatingCacheEntry {
  rating: number;
  votes: number;
  fetchedAt: number;
}

interface CacheFile {
  version: 1;
  ids: Record<string, IdCacheEntry>;
  ratings: Record<string, RatingCacheEntry>;
}

let cache: CacheFile | null = null;

function isConfigured(value: ImdbCredentials): boolean {
  return Boolean(
    value.apiKey &&
    value.dataSetId &&
    value.revisionId &&
    value.assetId &&
    value.accessKeyId &&
    value.secretAccessKey,
  );
}

function resolveCredentials(): ImdbCredentials | null {
  const credentials = { ...builtinImdbCredentials };
  return isConfigured(credentials) ? credentials : null;
}

export function imdbStatus(): { configured: boolean; source: 'builtin' | 'none' } {
  return {
    configured: resolveCredentials() !== null,
    source: resolveCredentials() ? 'builtin' : 'none',
  };
}

function cachePath(): string {
  return join(app.getPath('userData'), 'imdb-cache.json');
}

function emptyCache(): CacheFile {
  return { version: 1, ids: {}, ratings: {} };
}

function loadCache(): CacheFile {
  if (cache) return cache;
  try {
    const parsed: unknown = JSON.parse(readFileSync(cachePath(), 'utf8'));
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      (parsed as CacheFile).version === 1 &&
      typeof (parsed as CacheFile).ids === 'object' &&
      typeof (parsed as CacheFile).ratings === 'object'
    ) {
      cache = parsed as CacheFile;
    } else {
      cache = emptyCache();
    }
  } catch {
    cache = emptyCache();
  }
  return cache;
}

function prune(entries: Record<string, unknown>, now: number, ttl: number): void {
  const keys = Object.keys(entries);
  for (const key of keys) {
    const entry = entries[key] as { fetchedAt?: number } | undefined;
    if (!entry || typeof entry.fetchedAt !== 'number' || now - entry.fetchedAt > ttl) {
      delete entries[key];
    }
  }
  const remaining = Object.keys(entries);
  if (remaining.length <= MAX_CACHE_ENTRIES) return;
  remaining
    .sort((left, right) => {
      const leftAt = (entries[left] as { fetchedAt?: number }).fetchedAt ?? 0;
      const rightAt = (entries[right] as { fetchedAt?: number }).fetchedAt ?? 0;
      return leftAt - rightAt;
    })
    .slice(0, remaining.length - MAX_CACHE_ENTRIES)
    .forEach((key) => delete entries[key]);
}

function persistCache(): void {
  if (!cache) return;
  const now = Date.now();
  prune(cache.ids, now, ID_TTL_MS);
  prune(cache.ratings, now, RATING_TTL_MS);
  try {
    mkdirSync(app.getPath('userData'), { recursive: true });
    writeFileSync(cachePath(), JSON.stringify(cache), { encoding: 'utf8', mode: 0o600 });
  } catch {
    // The cache is an optimization; never fail a rating request over it.
  }
}

function isImdbId(value: unknown): value is string {
  return typeof value === 'string' && ID_PATTERN.test(value);
}

function parseItems(value: unknown): ImdbRatingRequest[] {
  if (!Array.isArray(value)) throw errors.invalidInput('Invalid IMDb items');
  const items: ImdbRatingRequest[] = [];
  const seen = new Set<string>();

  for (const raw of value.slice(0, MAX_ITEMS)) {
    if (typeof raw !== 'object' || raw === null) continue;
    const entry = raw as Record<string, unknown>;
    const mediaType = entry.mediaType;
    const tmdbId = entry.tmdbId;
    if (mediaType !== 'movie' && mediaType !== 'tv') continue;
    if (typeof tmdbId !== 'number' || !Number.isInteger(tmdbId) || tmdbId <= 0) continue;

    const key = `${mediaType}:${tmdbId}`;
    if (seen.has(key)) continue;
    seen.add(key);

    items.push({
      mediaType,
      tmdbId,
      ...(isImdbId(entry.imdbId) ? { imdbId: entry.imdbId } : {}),
    });
  }

  return items;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchGraphql(query: string, credentials: ImdbCredentials): Promise<unknown> {
  const url = new URL(ENDPOINT);
  const body = JSON.stringify({ query });
  const headers = signAwsRequest({
    method: 'POST',
    url,
    headers: {
      host: url.host,
      'content-type': 'application/json',
      accept: 'application/json',
      'x-api-key': credentials.apiKey,
      'x-amzn-dataexchange-data-set-id': credentials.dataSetId,
      'x-amzn-dataexchange-revision-id': credentials.revisionId,
      'x-amzn-dataexchange-asset-id': credentials.assetId,
    },
    body,
    accessKeyId: credentials.accessKeyId,
    secretAccessKey: credentials.secretAccessKey,
    ...(credentials.sessionToken ? { sessionToken: credentials.sessionToken } : {}),
    region: REGION,
    service: SERVICE,
  });
  // Node requires Host to be supplied by fetch itself, not by callers.
  delete headers.host;

  let response: Response;
  try {
    response = await fetch(url, { method: 'POST', headers, body });
  } catch {
    throw errors.network('Could not reach the IMDb API');
  }

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw errors.invalidKey();
    }
    if (response.status === 429) throw errors.rateLimited(60);
    if (response.status >= 500) throw errors.upstream();
    throw errors.server();
  }

  try {
    return (await response.json()) as unknown;
  } catch {
    throw errors.server('IMDb returned invalid JSON');
  }
}

async function fetchTmdbImdbId(mediaType: 'movie' | 'tv', tmdbId: number): Promise<string | null> {
  try {
    const raw = (await tmdbGet(`/${mediaType}/${tmdbId}/external_ids`, undefined)) as {
      imdb_id?: string | null;
    };
    return isImdbId(raw?.imdb_id) ? raw.imdb_id : null;
  } catch {
    return null;
  }
}

async function mapWithConcurrency<T, R>(
  values: T[],
  limit: number,
  mapper: (value: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(values.length);
  let index = 0;

  async function worker(): Promise<void> {
    while (index < values.length) {
      const current = index;
      index += 1;
      const value = values[current];
      if (value !== undefined) results[current] = await mapper(value);
    }
  }

  await Promise.all(Array.from({ length: Math.min(limit, values.length) }, () => worker()));
  return results;
}

interface RatingsResponse {
  data?: {
    titles?: ({
      id?: string;
      ratingsSummary?: { aggregateRating?: number | null; voteCount?: number | null } | null;
    } | null)[];
  };
}

async function fetchRatings(
  ids: string[],
  credentials: ImdbCredentials,
): Promise<Record<string, ImdbRatingValue>> {
  if (ids.length === 0) return {};
  const list = ids.map((id) => JSON.stringify(id)).join(', ');
  const query = `query { titles(ids: [${list}]) { id ratingsSummary { aggregateRating voteCount } } }`;
  const raw = (await fetchGraphql(query, credentials)) as RatingsResponse;
  const result: Record<string, ImdbRatingValue> = {};

  for (const title of raw.data?.titles ?? []) {
    if (!title || !isImdbId(title.id)) continue;
    const rating = title.ratingsSummary?.aggregateRating;
    const votes = title.ratingsSummary?.voteCount;
    if (typeof rating !== 'number' || rating <= 0) continue;
    result[title.id] = {
      rating,
      votes: typeof votes === 'number' && votes > 0 ? votes : 0,
      imdbId: title.id,
    };
  }

  return result;
}

/** Returns ratings keyed by `mediaType:tmdbId`; missing entries are simply absent. */
export async function imdbRatings(rawItems: unknown): Promise<Record<string, ImdbRatingValue>> {
  const credentials = resolveCredentials();
  if (!credentials) return {};

  const items = parseItems(rawItems);
  if (items.length === 0) return {};

  const store = loadCache();
  const now = Date.now();
  const ids = new Map<string, string | null>();
  const missingIdItems: ImdbRatingRequest[] = [];

  for (const item of items) {
    if (item.imdbId) {
      const key = `${item.mediaType}:${item.tmdbId}`;
      ids.set(key, item.imdbId);
      store.ids[key] = { imdbId: item.imdbId, fetchedAt: now };
      continue;
    }
    const cached = store.ids[`${item.mediaType}:${item.tmdbId}`];
    const ttl = cached?.imdbId ? ID_TTL_MS : ID_MISS_TTL_MS;
    if (cached && now - cached.fetchedAt <= ttl) {
      ids.set(`${item.mediaType}:${item.tmdbId}`, cached.imdbId);
    } else {
      missingIdItems.push(item);
    }
  }

  if (missingIdItems.length > 0) {
    const resolved = await mapWithConcurrency(missingIdItems, 6, async (item) => {
      const imdbId = await fetchTmdbImdbId(item.mediaType, item.tmdbId);
      return { item, imdbId };
    });
    for (const { item, imdbId } of resolved) {
      const key = `${item.mediaType}:${item.tmdbId}`;
      ids.set(key, imdbId);
      store.ids[key] = { imdbId, fetchedAt: now };
    }
    persistCache();
  }

  const uniqueIds = [...new Set([...ids.values()].filter((id): id is string => Boolean(id)))];
  const missingRatings = uniqueIds.filter((id) => {
    const cached = store.ratings[id];
    return !cached || now - cached.fetchedAt > RATING_TTL_MS;
  });

  if (missingRatings.length > 0) {
    for (let offset = 0; offset < missingRatings.length; offset += 25) {
      const chunk = missingRatings.slice(offset, offset + 25);
      try {
        const ratings = await fetchRatings(chunk, credentials);
        for (const [id, value] of Object.entries(ratings)) {
          store.ratings[id] = {
            rating: value.rating,
            votes: value.votes,
            fetchedAt: now,
          };
        }
      } catch (error) {
        log.warn('IMDb rating batch failed', error);
      }
      if (offset + 25 < missingRatings.length) await sleep(150);
    }
    persistCache();
  }

  const result: Record<string, ImdbRatingValue> = {};
  for (const item of items) {
    const key = `${item.mediaType}:${item.tmdbId}`;
    const imdbId = ids.get(key) ?? null;
    if (!imdbId) continue;
    const rating = store.ratings[imdbId];
    if (!rating) continue;
    result[key] = { rating: rating.rating, votes: rating.votes, imdbId };
  }
  return result;
}
