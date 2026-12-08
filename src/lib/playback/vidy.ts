import { VIDY_SERVERS } from './provider-declarations';
import type {
  NativeServer,
  NativeServerAudio,
  NativeSource,
  NativeStream,
  NativeStreamRequest,
} from './types';
import { decryptVidyPayload } from './vidy-crypto';

export { VIDY_SERVERS };

/**
 * Vidy's public player talks to a small JSON API for the actual streams. The
 * response is encrypted, and request headers matter: the CDN rejects media
 * requests without Vidy's own referer, which the Electron shell injects while
 * the native player is open.
 *
 * Only `https:` URLs leave this module; a compromised response cannot point
 * the player at a local file or a data URL.
 */
const API_ORIGIN = 'https://api.wecollege.net';

interface SeedCacheEntry {
  seed: string;
  expiresAt: number;
}

/** Seeds live for about 30 seconds; share them across server switches. */
const seedCaches = new WeakMap<typeof fetch, Map<number, SeedCacheEntry>>();

/** Kept as a named export for callers that still type a Vidy lane directly. */
export type VidyServerAudio = NativeServerAudio;
export type VidyServer = NativeServer;

/**
 * Vidy's own player walks its whole server list when a lane has no stream, so
 * the native fallback chain does the same for every original-audio server.
 * Localised lanes stay opt-in: an English title must never land on German or
 * Hindi audio just because those lanes answered first.
 *
 * `phoenix` and `atlanta` resolve their catalogue through TMDB metadata, which
 * makes them useful fallbacks when a CDN lane returns a different film, but
 * they are not more reliable than the CDN-backed US lanes Vidy itself prefers.
 */
const AUTO_LANES: readonly string[] = VIDY_SERVERS.filter(
  (server) => server.audio === 'original',
).map((server) => server.id);

/**
 * Playlist runtime may differ from TMDB by credits, an extended cut or a
 * different encode, but it should never be off by a large fraction. A wrong
 * title is typically tens of minutes out, so 15% (or six minutes) is wide
 * enough for normal drift and narrow enough to catch another film.
 */
const RUNTIME_TOLERANCE_RATIO = 0.15;
const RUNTIME_TOLERANCE_MIN_SECONDS = 6 * 60;

/**
 * Vidy's API pages can stay open for minutes without answering. Every request
 * gets a deadline so one dead lane cannot block server switching forever.
 */
const REQUEST_TIMEOUT_MS = 20_000;
const PROBE_TIMEOUT_MS = 8_000;
const SEED_ATTEMPTS = 2;
/** Vidy's own player retries a failed lane once before moving on. */
const LANE_ATTEMPTS = 2;
/**
 * A provider-wide outage should not spend minutes walking every lane twice.
 * Forced lanes keep their own single-lane budget.
 */
const AUTO_RESOLVE_TIMEOUT_MS = 45_000;

export type VidySource = NativeSource;

export type VidyStream = NativeStream;

export type VidyRequest = NativeStreamRequest;

export class VidyResolveError extends Error {
  constructor(message = 'No playable source was found for this title') {
    super(message);
    this.name = 'VidyResolveError';
  }
}

const QUALITY_ORDER = ['2160p', '1440p', '1080p', '720p', '480p', '360p', 'auto'] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Vidy labels its 4K variants "4K" as well as "2160p". */
function normaliseQuality(value: string): string {
  const quality = value.trim().toLowerCase();
  if (quality === '4k' || quality === 'uhd') return '2160p';
  return /^\d{3,4}$/.test(quality) ? `${quality}p` : quality;
}

/**
 * Runs one request with a deadline. The caller's signal still aborts the
 * request immediately; the deadline only covers a stalled provider.
 */
async function timedFetch(
  fetchImpl: typeof fetch,
  url: string,
  init: RequestInit,
  signal: AbortSignal | undefined,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const abort = (): void => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', abort, { once: true });
  }
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

function httpsUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

function bestSource(sources: readonly VidySource[]): VidySource | null {
  let best: VidySource | null = null;
  let bestRank = Number.POSITIVE_INFINITY;
  const order: readonly string[] = QUALITY_ORDER;
  for (const source of sources) {
    const rank = order.indexOf(normaliseQuality(source.quality));
    const position = rank === -1 ? order.length : rank;
    if (position < bestRank) {
      best = source;
      bestRank = position;
    }
  }
  return best;
}

/** Resolves the first HLS variant listed in a master playlist. */
function firstVariant(playlist: string, playlistUrl: string): string | null {
  const lines = playlist.split(/\r?\n/);
  for (let index = 0; index < lines.length - 1; index += 1) {
    if (!lines[index]?.startsWith('#EXT-X-STREAM-INF')) continue;
    const candidate = lines[index + 1]?.trim();
    if (!candidate || candidate.startsWith('#')) continue;
    try {
      const url = new URL(candidate, playlistUrl);
      return url.protocol === 'https:' ? url.href : null;
    } catch {
      return null;
    }
  }
  return null;
}

/** Sums `#EXTINF` entries; null when the response is not a media playlist. */
function playlistSeconds(playlist: string): number | null {
  let total = 0;
  let segments = 0;
  for (const match of playlist.matchAll(/#EXTINF:([\d.]+)/g)) {
    const value = Number(match[1]);
    if (!Number.isFinite(value)) return null;
    total += value;
    segments += 1;
  }
  return segments > 0 ? total : null;
}

/**
 * Reads the duration from an HLS playlist. A master playlist is followed one
 * level down; anything else (MP4, an unreadable response) is unknown, which
 * the caller treats as "cannot validate" rather than "wrong".
 */
async function probePlaylistSeconds(
  url: string,
  fetchImpl: typeof fetch,
  signal?: AbortSignal,
  depth = 0,
): Promise<number | null> {
  if (depth > 1) return null;

  const init: RequestInit = {
    headers: { accept: 'application/vnd.apple.mpegurl, application/x-mpegURL, */*' },
  };

  let response: Response;
  try {
    response = await timedFetch(fetchImpl, url, init, signal, PROBE_TIMEOUT_MS);
  } catch (error) {
    if (signal?.aborted) throw error;
    return null;
  }
  if (!response.ok) return null;

  let body: string;
  try {
    body = await response.text();
  } catch (error) {
    if (signal?.aborted) throw error;
    return null;
  }

  const seconds = playlistSeconds(body);
  if (seconds !== null) return seconds;

  const variant = firstVariant(body, url);
  return variant ? probePlaylistSeconds(variant, fetchImpl, signal, depth + 1) : null;
}

function runtimeMatches(actualSeconds: number, expectedMinutes: number): boolean {
  const expectedSeconds = expectedMinutes * 60;
  const tolerance = Math.max(
    RUNTIME_TOLERANCE_MIN_SECONDS,
    expectedSeconds * RUNTIME_TOLERANCE_RATIO,
  );
  return Math.abs(actualSeconds - expectedSeconds) <= tolerance;
}

function parseSources(raw: unknown): VidySource[] {
  if (!Array.isArray(raw)) return [];
  const sources: VidySource[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const url = httpsUrl(item.url);
    if (!url || seen.has(url)) continue;
    const quality =
      typeof item.quality === 'string' && item.quality.trim() ? item.quality.trim() : 'auto';
    seen.add(url);
    sources.push({ quality, url });
  }
  return sources;
}

/** Turns the decrypted JSON body into the small shape the player consumes. */
export function parseVidyStream(raw: unknown): VidyStream | null {
  if (!isRecord(raw)) return null;

  const sources = parseSources(raw.sources);
  const playlist = httpsUrl(raw.playlist);
  if (sources.length === 0 && !playlist) return null;

  const fallback = bestSource(sources);
  const url = playlist ?? fallback?.url;
  if (!url) return null;

  return {
    url,
    sources,
    thumbnail: httpsUrl(raw.thumbnail),
    lane: null,
  };
}

/** Exposed for tests; the resolver is the only production caller. */
export function decodeVidyStream(
  payload: string,
  mediaId: number,
  seed: string,
): VidyStream | null {
  let decoded: string;
  try {
    decoded = decryptVidyPayload(payload, seed, mediaId);
  } catch {
    return null;
  }

  try {
    return parseVidyStream(JSON.parse(decoded) as unknown);
  } catch {
    return null;
  }
}

/** Mirrors the player's axios serialiser: the title is encoded twice. */
function encodeQuery(values: readonly [string, string][]): string {
  return values
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join('&');
}

function sourcesUrl(lane: string, request: VidyRequest, title: string, seed: string): string {
  const isTv = request.mediaType === 'tv';
  const values: [string, string][] = [
    ['title', encodeURIComponent(title)],
    ['mediaType', request.mediaType],
  ];
  if (request.year !== undefined && request.year !== null && String(request.year).trim()) {
    values.push(['year', String(request.year)]);
  }
  values.push(
    ['episodeId', String(isTv ? (request.episode ?? 1) : 1)],
    ['seasonId', String(isTv ? (request.season ?? 1) : 1)],
    ['tmdbId', String(request.tmdbId)],
  );
  if (request.imdbId?.trim()) values.push(['imdbId', request.imdbId.trim()]);
  values.push(['enc', '2'], ['seed', seed]);

  return `${API_ORIGIN}/${lane}/sources?${encodeQuery(values)}`;
}

async function fetchSeed(
  tmdbId: number,
  fetchImpl: typeof fetch,
  signal?: AbortSignal,
  refresh = false,
): Promise<string> {
  let cache = seedCaches.get(fetchImpl);
  if (!cache) {
    cache = new Map();
    seedCaches.set(fetchImpl, cache);
  }
  if (refresh) cache.delete(tmdbId);

  const now = Date.now();
  const cached = cache.get(tmdbId);
  if (cached && cached.expiresAt - 5_000 > now) return cached.seed;

  const init: RequestInit = { headers: { accept: 'application/json, text/plain, */*' } };
  let lastError: unknown = null;

  for (let attempt = 0; attempt < SEED_ATTEMPTS; attempt += 1) {
    try {
      const response = await timedFetch(
        fetchImpl,
        `${API_ORIGIN}/seed?mediaId=${tmdbId}`,
        init,
        signal,
        REQUEST_TIMEOUT_MS,
      );
      if (!response.ok) throw new VidyResolveError('Vidy did not return a stream key');

      const body = (await response.json()) as unknown;
      if (!isRecord(body) || typeof body.seed !== 'string' || !body.seed) {
        throw new VidyResolveError('Vidy did not return a stream key');
      }

      const ttl =
        typeof body.ttlMs === 'number' && Number.isFinite(body.ttlMs) ? body.ttlMs : 30_000;
      cache.set(tmdbId, {
        seed: body.seed,
        expiresAt: Date.now() + Math.max(5_000, ttl),
      });
      return body.seed;
    } catch (error) {
      if (signal?.aborted) throw error;
      lastError = error;
    }
  }

  throw lastError instanceof VidyResolveError
    ? lastError
    : new VidyResolveError('Vidy did not return a stream key');
}

/**
 * Resolves a Vidy stream for a movie or episode.
 *
 * Titles are tried in order because Vidy's per-lane indexes prefer the English
 * name; the original title is the fallback for localised metadata.
 */
export async function resolveVidyStream(
  request: VidyRequest,
  fetchImpl: typeof fetch = fetch,
): Promise<VidyStream> {
  if (!Number.isInteger(request.tmdbId) || request.tmdbId <= 0) {
    throw new VidyResolveError('A valid TMDB id is required');
  }

  const titles = [...new Set(request.titles.map((title) => title.trim()).filter(Boolean))];
  if (titles.length === 0) throw new VidyResolveError('A title is required');

  const requested = request.lane?.trim().toLowerCase() ?? '';
  const forcedLane = requested && requested !== 'auto' ? requested : null;
  if (forcedLane && !VIDY_SERVERS.some((server) => server.id === forcedLane)) {
    throw new VidyResolveError('That Vidy server is not available');
  }
  const lanes = forcedLane ? [forcedLane] : AUTO_LANES;

  let seed = await fetchSeed(request.tmdbId, fetchImpl, request.signal);

  const expectedRuntime =
    typeof request.runtimeMinutes === 'number' &&
    Number.isFinite(request.runtimeMinutes) &&
    request.runtimeMinutes > 0
      ? request.runtimeMinutes
      : null;

  // A lane can answer for the right TMDB id but with the wrong film. Keep the
  // first successful answer so playback still works when no lane matches the
  // expected runtime, but prefer a lane that does.
  let firstStream: VidyStream | null = null;
  const deadline = forcedLane ? Number.POSITIVE_INFINITY : Date.now() + AUTO_RESOLVE_TIMEOUT_MS;

  resolution: for (const title of titles) {
    for (const lane of lanes) {
      let stream: VidyStream | null = null;

      for (let attempt = 0; attempt < LANE_ATTEMPTS; attempt += 1) {
        const remainingMs = deadline - Date.now();
        if (remainingMs <= 0) break resolution;

        const init: RequestInit = {
          headers: { accept: 'application/json, text/plain, */*' },
        };

        let response: Response;
        try {
          response = await timedFetch(
            fetchImpl,
            sourcesUrl(lane, request, title, seed),
            init,
            request.signal,
            Math.min(REQUEST_TIMEOUT_MS, remainingMs),
          );
        } catch (error) {
          if (request.signal?.aborted) throw error;
          // A stalled or dropped request can recover on the retry.
          continue;
        }

        if (response.status === 401 && attempt + 1 < LANE_ATTEMPTS) {
          // Seeds last about 30 seconds; refresh once before replaying the
          // lane. Vidy's own player does the same.
          try {
            seed = await fetchSeed(request.tmdbId, fetchImpl, request.signal, true);
          } catch (error) {
            if (request.signal?.aborted) throw error;
          }
          continue;
        }

        if (response.status === 429 || response.status >= 500) continue;
        if (!response.ok) break;

        let payload: string;
        try {
          payload = (await response.text()).trim();
        } catch (error) {
          if (request.signal?.aborted) throw error;
          continue;
        }
        if (!payload) continue;

        try {
          stream = decodeVidyStream(payload, request.tmdbId, seed);
        } catch {
          stream = null;
        }
        if (stream) break;

        // A payload that will not decode can mean a recycled seed. Refresh
        // once; a genuinely malformed answer still fails this lane.
        if (attempt + 1 < LANE_ATTEMPTS) {
          try {
            seed = await fetchSeed(request.tmdbId, fetchImpl, request.signal, true);
          } catch (error) {
            if (request.signal?.aborted) throw error;
            break;
          }
        }
      }

      if (!stream) continue;
      stream = { ...stream, lane };

      firstStream ??= stream;
      // The user picked this lane explicitly, so trust it. Probing the
      // playlist here makes a slow 4K CDN look like an unavailable server.
      if (forcedLane || expectedRuntime === null) return stream;
      if (Date.now() >= deadline) break resolution;

      let seconds: number | null;
      try {
        seconds = await probePlaylistSeconds(stream.url, fetchImpl, request.signal);
      } catch (error) {
        if (request.signal?.aborted) throw error;
        return stream;
      }

      // An unreadable duration means "cannot verify", not "wrong".
      if (seconds === null || runtimeMatches(seconds, expectedRuntime)) return stream;
    }
  }

  if (firstStream) return firstStream;
  throw new VidyResolveError();
}
