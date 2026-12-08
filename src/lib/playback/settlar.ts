import { SETTLAR_SERVERS } from './provider-declarations';
import { baseScore, sameTitle, seasonFromTitle, stripSeasonMarkers } from './titles';
import type { NativeStream, NativeStreamRequest } from './types';

export { SETTLAR_SERVERS };

/**
 * Settlar is the player behind ani.pm (`anipm.pk`), the site Vela's anime
 * catalog mirrors. ani.pm has no TMDB route, so its own catalog API is the
 * mapping layer:
 *
 * 1. `/api/anime/search?q=` answers by title and returns the internal route.
 * 2. `/api/anime/playback-bootstrap/settlar/<route>?ep=&lang=` returns a signed
 *    selection for that episode and audio lane.
 * 3. `/api/anime/settlar/preview-session?selection=` exchanges it for the
 *    embed URL, whose `t` token answers `/api/embed/session` with the HLS
 *    master on `media.settlar.io`.
 *
 * The shell injects Settlar's own origin/referer, relaxes CORS and keeps
 * ani.pm on its own origin while this provider is active (declared in
 * `provider-declarations.ts`, applied by `electron/streams.ts`). The media
 * host sits behind Cloudflare, which serves a real Chromium request but
 * rejects plain HTTP clients, so resolution stays in the renderer.
 */
const ANIPM_ORIGIN = 'https://anipm.pk';
const SETTLAR_ORIGIN = 'https://embed.settlar.io';
const REQUEST_TIMEOUT_MS = 30_000;
const CACHE_TTL_MS = 10 * 60_000;
const CANDIDATE_LIMIT = 6;

const AUTO_LANES = ['sub', 'dub'] as const;
type SettlarLane = (typeof AUTO_LANES)[number];

export class SettlarResolveError extends Error {
  constructor(message = 'No playable source was found for this title') {
    super(message);
    this.name = 'SettlarResolveError';
  }
}

interface AnipmAnime {
  id: number;
  routeId: string;
  title: string;
  native?: string | null | undefined;
  providerTitles?: readonly string[] | null | undefined;
  type?: string | null | undefined;
  year?: number | null | undefined;
  episodeCount?: number | null | undefined;
  source?: string | null | undefined;
}

interface ScoredAnime {
  anime: AnipmAnime;
  score: number;
  /** Franchise title with season wording removed, used to order split seasons. */
  base: string;
}

interface AnipmBootstrap {
  source?: string | null | undefined;
  episode?: number | null | undefined;
  effectiveLanguage?: string | null | undefined;
  settlarSelection?: string | null | undefined;
}

const cache = new Map<string, { expires: number; value: unknown }>();

/** Test helper; production resolvers keep the catalog warm between episodes. */
export function clearSettlarCache(): void {
  cache.clear();
}

async function cachedSearch(key: string, load: () => Promise<AnipmAnime[]>): Promise<AnipmAnime[]> {
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && hit.expires > now) return hit.value as AnipmAnime[];

  const value = await load();
  // A transient Cloudflare/CORS failure must not pin an empty catalog for the
  // whole cache window; only successful searches are worth remembering.
  if (value.length > 0) cache.set(key, { expires: now + CACHE_TTL_MS, value });
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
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

function matchesHost(host: string, allowed: string): boolean {
  return host === allowed || host.endsWith(`.${allowed}`);
}

function uniqueStrings(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const trimmed = value.trim();
    const key = trimmed.toLowerCase();
    if (!trimmed || seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}

function ordinal(value: number): string {
  const modulo100 = value % 100;
  if (modulo100 >= 11 && modulo100 <= 13) return `${value}th`;
  const suffix = value % 10 === 1 ? 'st' : value % 10 === 2 ? 'nd' : value % 10 === 3 ? 'rd' : 'th';
  return `${value}${suffix}`;
}

function titleValues(anime: AnipmAnime): string[] {
  return uniqueStrings([anime.title, anime.native ?? '', ...(anime.providerTitles ?? [])]).filter(
    Boolean,
  );
}

function seasonMarker(anime: AnipmAnime): number | null {
  return seasonFromTitle(anime.title) ?? (anime.native ? seasonFromTitle(anime.native) : null);
}

function matchesSeasonTitle(anime: AnipmAnime, request: NativeStreamRequest): boolean {
  const seasonTitle = request.seasonTitle?.trim();
  if (!seasonTitle) return false;
  return titleValues(anime).some((value) => sameTitle(value, seasonTitle));
}

function seasonScore(anime: AnipmAnime, request: NativeStreamRequest): number | null {
  if (request.mediaType !== 'tv') return 0;

  const wanted = request.season ?? 1;
  const marker = seasonMarker(anime);
  if (marker === wanted) return 120;
  if (matchesSeasonTitle(anime, request)) return 90;
  if (marker === null && wanted === 1) return 30;
  // A single catalog entry can hold several TMDB seasons. When the caller
  // supplies the absolute episode number, the base entry is still usable.
  if (marker === null && typeof request.absoluteEpisode === 'number') return 20;
  return null;
}

function typeScore(anime: AnipmAnime, request: NativeStreamRequest): number {
  const type = (anime.type ?? '').toLowerCase();
  if (request.mediaType === 'movie') {
    return type === 'movie' ? 40 : -1;
  }
  if (type === 'tv') return 30;
  if (type === 'ona' || type === 'ova') return 15;
  if (
    type === 'movie' ||
    type === 'special' ||
    type === 'music' ||
    type === 'cm' ||
    type === 'pv'
  ) {
    return -1;
  }
  return 0;
}

function yearScore(anime: AnipmAnime, request: NativeStreamRequest): number {
  const candidate = numberOf(anime.year);
  const requested = numberOf(request.year);
  if (candidate === null || requested === null) return 0;
  if (candidate === requested) return 15;
  return Math.abs(candidate - requested) <= 1 ? 5 : 0;
}

function numberOf(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && /^\d{4}$/.test(value)) return Number(value);
  return null;
}

function scoreAnime(anime: AnipmAnime, request: NativeStreamRequest): ScoredAnime | null {
  const candidateBases = titleValues(anime).map(stripSeasonMarkers).filter(Boolean);
  const requestBases = request.titles.map(stripSeasonMarkers).filter(Boolean);
  let best = 0;
  for (const candidate of candidateBases) {
    for (const requested of requestBases) {
      best = Math.max(best, baseScore(candidate, requested));
    }
  }
  if (best <= 0) return null;

  const type = typeScore(anime, request);
  if (type < 0) return null;

  const season = seasonScore(anime, request) ?? 0;
  const playable = anime.source === 'settlar';
  const base = stripSeasonMarkers(anime.title) || candidateBases[0] || '';
  return {
    anime,
    // Unplayable catalog entries stay in the list so split-season offsets can
    // count them, but they never win a direct attempt.
    score: best + season + type + yearScore(anime, request) - (playable ? 0 : 500),
    base,
  };
}

function searchQueries(request: NativeStreamRequest): string[] {
  const titles = uniqueStrings(request.titles).slice(0, 2);
  const queries: string[] = [];
  for (const title of titles) {
    queries.push(title);
    if (request.mediaType !== 'tv') continue;
    const season = request.season ?? 1;
    if (season > 1) {
      queries.push(`${title} Season ${season}`);
      queries.push(`${title} ${ordinal(season)} Season`);
    }
    if (request.seasonTitle) queries.push(`${title} ${request.seasonTitle}`);
  }
  return uniqueStrings(queries).slice(0, 6);
}

async function fetchJson(
  url: string,
  fetchImpl: typeof fetch,
  signal: AbortSignal,
): Promise<unknown> {
  const response = await fetchImpl(url, {
    headers: { accept: 'application/json' },
    signal,
    cache: 'no-store',
  });
  return response.ok ? ((await response.json()) as unknown) : null;
}

function isAnime(value: unknown): value is AnipmAnime {
  return (
    isRecord(value) &&
    typeof value.id === 'number' &&
    typeof value.routeId === 'string' &&
    typeof value.title === 'string'
  );
}

function animeList(payload: unknown): AnipmAnime[] {
  if (!isRecord(payload) || !Array.isArray(payload.items)) return [];
  return payload.items.filter(isAnime);
}

async function searchAnime(
  query: string,
  fetchImpl: typeof fetch,
  signal: AbortSignal,
): Promise<AnipmAnime[]> {
  return cachedSearch(`search:${query.toLowerCase()}`, async () => {
    const payload = await fetchJson(
      `${ANIPM_ORIGIN}/api/anime/search?q=${encodeURIComponent(query)}`,
      fetchImpl,
      signal,
    );
    return animeList(payload);
  });
}

async function findCandidates(
  request: NativeStreamRequest,
  fetchImpl: typeof fetch,
  signal: AbortSignal,
): Promise<ScoredAnime[]> {
  const results = await Promise.allSettled(
    searchQueries(request).map((query) => searchAnime(query, fetchImpl, signal)),
  );
  const byRoute = new Map<string, AnipmAnime>();
  for (const result of results) {
    if (result.status !== 'fulfilled') continue;
    for (const anime of result.value) byRoute.set(anime.routeId, anime);
  }

  return [...byRoute.values()]
    .map((anime) => scoreAnime(anime, request))
    .filter((scored): scored is ScoredAnime => scored !== null)
    .sort((left, right) => right.score - left.score);
}

/** The catalog episode a direct attempt should ask for, before lane checks. */
function directEpisode(candidate: ScoredAnime, request: NativeStreamRequest): number | null {
  if (request.mediaType === 'movie') return 1;

  const wanted = request.season ?? 1;
  const episode = request.episode ?? 1;
  const marker = seasonMarker(candidate.anime);
  if (marker === wanted) return episode;
  if (matchesSeasonTitle(candidate.anime, request)) return episode;
  if (marker === null && wanted === 1) return episode;
  if (marker === null && typeof request.absoluteEpisode === 'number') {
    return request.absoluteEpisode;
  }
  return null;
}

interface GroupTarget {
  candidate: ScoredAnime;
  episode: number;
}

/**
 * Split seasons sometimes carry part titles ("Final Season, Part 2") that name
 * no TMDB season. Ordering the franchise by release year and summing episode
 * counts turns the absolute episode back into the right part.
 */
function orderedGroup(group: readonly ScoredAnime[]): ScoredAnime[] | null {
  const sorted = [...group].sort((left, right) => {
    const year = (left.anime.year ?? 0) - (right.anime.year ?? 0);
    if (year !== 0) return year;
    const season = (seasonMarker(left.anime) ?? 0) - (seasonMarker(right.anime) ?? 0);
    if (season !== 0) return season;
    return left.anime.title.localeCompare(right.anime.title);
  });

  // Two entries from the same year with the same marker cannot be ordered
  // reliably, and a wrong offset is worse than falling back to the iframe.
  for (let index = 1; index < sorted.length; index += 1) {
    const previous = sorted[index - 1];
    const current = sorted[index];
    if (!previous || !current) continue;
    if (
      (previous.anime.year ?? 0) === (current.anime.year ?? 0) &&
      (seasonMarker(previous.anime) ?? 0) === (seasonMarker(current.anime) ?? 0)
    ) {
      return null;
    }
  }
  return sorted;
}

function cumulativeEpisode(group: readonly ScoredAnime[], absolute: number): GroupTarget | null {
  if (group.length === 0) return null;
  const ordered = orderedGroup(group);
  if (!ordered) return null;

  let offset = 0;
  for (const candidate of ordered) {
    const count = candidate.anime.episodeCount ?? 0;
    if (count <= 0) return null;
    if (absolute > offset && absolute <= offset + count) {
      return { candidate, episode: absolute - offset };
    }
    offset += count;
  }
  return null;
}

async function fetchBootstrap(
  routeId: string,
  episode: number,
  lane: SettlarLane,
  fetchImpl: typeof fetch,
  signal: AbortSignal,
): Promise<AnipmBootstrap | null> {
  const payload = await fetchJson(
    `${ANIPM_ORIGIN}/api/anime/playback-bootstrap/settlar/${encodeURIComponent(
      routeId,
    )}?ep=${encodeURIComponent(String(episode))}&lang=${lane}&core=0`,
    fetchImpl,
    signal,
  );
  return isRecord(payload) ? (payload as AnipmBootstrap) : null;
}

async function embedToken(
  selection: string,
  episode: number,
  lane: SettlarLane,
  fetchImpl: typeof fetch,
  signal: AbortSignal,
): Promise<string | null> {
  const params = new URLSearchParams({
    selection,
    provider: 'anipm',
    ep: String(episode),
    channel: lane,
    telemetry: '0',
  });
  const payload = await fetchJson(
    `${ANIPM_ORIGIN}/api/anime/settlar/preview-session?${params.toString()}`,
    fetchImpl,
    signal,
  );
  if (!isRecord(payload)) return null;

  const embedUrl = httpsUrl(payload.embedUrl);
  if (!embedUrl) return null;
  try {
    const url = new URL(embedUrl);
    if (!matchesHost(url.hostname, 'settlar.io')) return null;
    return url.searchParams.get('t');
  } catch {
    return null;
  }
}

async function sessionSource(
  token: string,
  fetchImpl: typeof fetch,
  signal: AbortSignal,
): Promise<string | null> {
  const payload = await fetchJson(
    `${SETTLAR_ORIGIN}/api/embed/session?t=${encodeURIComponent(token)}`,
    fetchImpl,
    signal,
  );
  if (!isRecord(payload) || payload.kind !== 'hls') return null;
  return httpsUrl(payload.source);
}

async function attempt(
  anime: AnipmAnime,
  episode: number,
  lane: SettlarLane,
  fetchImpl: typeof fetch,
  signal: AbortSignal,
): Promise<NativeStream | null> {
  if (anime.source !== 'settlar') return null;
  if (!Number.isInteger(episode) || episode <= 0) return null;
  if (typeof anime.episodeCount === 'number' && anime.episodeCount > 0) {
    if (episode > anime.episodeCount) return null;
  }

  const bootstrap = await fetchBootstrap(anime.routeId, episode, lane, fetchImpl, signal);
  if (!bootstrap?.settlarSelection) return null;
  if (typeof bootstrap.episode === 'number' && bootstrap.episode !== episode) return null;
  if ((bootstrap.effectiveLanguage ?? '').toLowerCase() !== lane) return null;

  const token = await embedToken(bootstrap.settlarSelection, episode, lane, fetchImpl, signal);
  if (!token) return null;

  const source = await sessionSource(token, fetchImpl, signal);
  if (!source) return null;

  return {
    url: source,
    sources: [],
    thumbnail: null,
    lane,
    format: 'hls',
  };
}

async function resolveLane(
  request: NativeStreamRequest,
  lane: SettlarLane,
  fetchImpl: typeof fetch,
  signal: AbortSignal,
): Promise<NativeStream> {
  const candidates = await findCandidates(request, fetchImpl, signal);
  if (candidates.length === 0) {
    throw new SettlarResolveError('This title was not found on ani.pm');
  }

  for (const candidate of candidates.slice(0, CANDIDATE_LIMIT)) {
    const episode = directEpisode(candidate, request);
    if (episode === null) continue;
    const stream = await attempt(candidate.anime, episode, lane, fetchImpl, signal);
    if (stream) return stream;
  }

  if (request.mediaType === 'tv' && typeof request.absoluteEpisode === 'number') {
    const base = candidates[0]?.base;
    if (base) {
      const group = candidates.filter((candidate) => candidate.base === base);
      const target = cumulativeEpisode(group, request.absoluteEpisode);
      if (target) {
        const stream = await attempt(
          target.candidate.anime,
          target.episode,
          lane,
          fetchImpl,
          signal,
        );
        if (stream) return stream;
      }
    }
  }

  throw new SettlarResolveError('No playable Settlar source was found for this episode');
}

/** Resolves an ani.pm episode through Settlar for the native player. */
export async function resolveSettlarStream(
  request: NativeStreamRequest,
  fetchImpl: typeof fetch = fetch,
): Promise<NativeStream> {
  if (!Number.isInteger(request.tmdbId) || request.tmdbId <= 0) {
    throw new SettlarResolveError('A valid TMDB id is required');
  }
  if (request.mediaType === 'tv') {
    if (!Number.isInteger(request.season) || (request.season ?? 0) <= 0) {
      throw new SettlarResolveError('A valid season is required');
    }
    if (!Number.isInteger(request.episode) || (request.episode ?? 0) <= 0) {
      throw new SettlarResolveError('A valid episode is required');
    }
  }

  const requested = request.lane?.trim().toLowerCase() ?? '';
  const forcedLane = requested && requested !== 'auto' ? requested : null;
  if (forcedLane && !SETTLAR_SERVERS.some((server) => server.id === forcedLane)) {
    throw new SettlarResolveError('That Settlar audio track is not available');
  }
  const lanes: readonly SettlarLane[] = forcedLane ? [forcedLane as SettlarLane] : AUTO_LANES;

  const controller = new AbortController();
  const abort = (): void => controller.abort();
  if (request.signal) {
    if (request.signal.aborted) controller.abort();
    else request.signal.addEventListener('abort', abort, { once: true });
  }
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    for (const lane of lanes) {
      try {
        return await resolveLane(request, lane, fetchImpl, controller.signal);
      } catch (error) {
        if (controller.signal.aborted || forcedLane) throw error;
      }
    }
    throw new SettlarResolveError();
  } catch (error) {
    if (request.signal?.aborted) throw error;
    if (error instanceof SettlarResolveError) throw error;
    throw new SettlarResolveError();
  } finally {
    clearTimeout(timer);
    request.signal?.removeEventListener('abort', abort);
  }
}
