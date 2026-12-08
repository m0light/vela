import { MEGAPLAY_SERVERS } from './provider-declarations';
import { baseScore, sameTitle, seasonFromTitle, stripSeasonMarkers } from './titles';
import type { NativeStream, NativeStreamRequest } from './types';

export { MEGAPLAY_SERVERS };

/**
 * MegaPlay is the player KotoPlay embeds for anime episodes
 * (`megaplay.buzz/stream/s-2/<s-id>/<sub|dub>`). KotoPlay's catalog is the
 * mapping layer: it exposes TMDB/AniList metadata plus the MegaPlay `s_id` for
 * every chapter, and its search endpoint answers by title.
 *
 * The embed page carries the MegaPlay file id in `data-id`. `/stream/getSources`
 * then answers with an AES-CBC encrypted `enc` blob containing the HLS master
 * playlist. The key/IV below are the public constants from MegaPlay's own
 * `atp.min.js` bundle; the playlist CDN additionally requires the player's
 * referer, declared in `provider-declarations.ts` and injected by the Electron
 * shell while this provider is active.
 */
const KOTOPLAY_ORIGIN = 'https://kotoplay.to';
const MEGAPLAY_ORIGIN = 'https://megaplay.buzz';
const MEGAPLAY_PARAMS = { anitube: 'true', atpv: '51' } as const;
const SOURCE_ENC_KEY = 'i?LMTAx0Q6,:}50U';
const SOURCE_ENC_IV = "W0;27ToaUpl_P%'c";
const REQUEST_TIMEOUT_MS = 30_000;
const CACHE_TTL_MS = 10 * 60_000;
const CANDIDATE_LIMIT = 4;

const AUTO_LANES = ['sub', 'dub'] as const;
type MegaplayLane = (typeof AUTO_LANES)[number];

export class MegaplayResolveError extends Error {
  constructor(message = 'No playable source was found for this title') {
    super(message);
    this.name = 'MegaplayResolveError';
  }
}

interface KotoPlayChapter {
  id: number;
  chapter_number: string | number;
  s_id?: number | null | undefined;
  is_sub?: number | null | undefined;
  is_dub?: number | null | undefined;
}

interface KotoPlayAnime {
  id: number;
  slug: string;
  title: string;
  alternative?: string | null | undefined;
  titles?: string | null | undefined;
  type?: string | null | undefined;
  year?: number | null | undefined;
  tmdb_id?: number | null | undefined;
  mal_id?: number | null | undefined;
  chapters?: readonly KotoPlayChapter[] | undefined;
}

interface ScoredAnime {
  anime: KotoPlayAnime;
  score: number;
}

const cache = new Map<string, { expires: number; value: unknown }>();

/** Test helper; production resolvers keep the catalog warm between episodes. */
export function clearMegaplayCache(): void {
  cache.clear();
}

async function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && hit.expires > now) return hit.value as T;

  const value = await load();
  cache.set(key, { expires: now + CACHE_TTL_MS, value });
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

function base64UrlBytes(value: string): Uint8Array<ArrayBuffer> {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function paddedBytes(value: string, length: number): Uint8Array<ArrayBuffer> {
  const encoded = new TextEncoder().encode(value);
  const bytes = new Uint8Array(length);
  bytes.set(encoded.subarray(0, Math.min(length, encoded.length)));
  return bytes;
}

function titleVariants(anime: KotoPlayAnime): string[] {
  const values = [anime.title, anime.alternative, ...(anime.titles ?? '').split(/[;,]/)];
  return [
    ...new Set(
      values.map((value) => value?.trim()).filter((value): value is string => Boolean(value)),
    ),
  ];
}

function matchScore(anime: KotoPlayAnime, request: NativeStreamRequest): number {
  const candidateBases = titleVariants(anime).map(stripSeasonMarkers).filter(Boolean);
  const requestBases = request.titles.map(stripSeasonMarkers).filter(Boolean);
  let best = 0;
  for (const candidate of candidateBases) {
    for (const requested of requestBases) {
      best = Math.max(best, baseScore(candidate, requested));
    }
  }
  return best;
}

function typeScore(anime: KotoPlayAnime, request: NativeStreamRequest): number {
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

function seasonScore(anime: KotoPlayAnime, request: NativeStreamRequest): number | null {
  if (request.mediaType !== 'tv') return 0;

  const wanted = request.season ?? 1;
  const marker = seasonFromTitle(anime.title) ?? seasonFromTitle(anime.alternative ?? '');
  if (marker === wanted) return 120;

  const seasonTitle = request.seasonTitle;
  if (seasonTitle && titleVariants(anime).some((title) => sameTitle(title, seasonTitle))) {
    return 90;
  }
  if (marker === null && wanted === 1) return 30;
  // A single KotoPlay entry can hold several TMDB seasons. When the caller
  // supplies the absolute episode number, the base entry is still usable.
  if (marker === null && typeof request.absoluteEpisode === 'number') return 20;
  return null;
}

function yearScore(anime: KotoPlayAnime, request: NativeStreamRequest): number {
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

function scoreAnime(anime: KotoPlayAnime, request: NativeStreamRequest): ScoredAnime | null {
  const base = matchScore(anime, request);
  if (base <= 0) return null;

  const season = seasonScore(anime, request);
  if (season === null) return null;

  const type = typeScore(anime, request);
  if (type < 0) return null;

  const tmdb = anime.tmdb_id === request.tmdbId ? 1000 : 0;
  return { anime, score: base + season + type + yearScore(anime, request) + tmdb };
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

async function fetchText(
  url: string,
  fetchImpl: typeof fetch,
  signal: AbortSignal,
): Promise<string | null> {
  const response = await fetchImpl(url, {
    headers: { accept: 'text/html,application/xhtml+xml' },
    signal,
    cache: 'no-store',
  });
  return response.ok ? response.text() : null;
}

function isChapter(value: unknown): value is KotoPlayChapter {
  return (
    isRecord(value) &&
    typeof value.id === 'number' &&
    (typeof value.chapter_number === 'string' || typeof value.chapter_number === 'number')
  );
}

function isAnime(value: unknown): value is KotoPlayAnime {
  return (
    isRecord(value) &&
    typeof value.id === 'number' &&
    typeof value.slug === 'string' &&
    typeof value.title === 'string'
  );
}

function animeList(payload: unknown): KotoPlayAnime[] {
  if (!isRecord(payload) || !Array.isArray(payload.anime)) return [];
  return payload.anime.filter(isAnime).map((anime) => ({
    ...anime,
    chapters: Array.isArray(anime.chapters) ? anime.chapters.filter(isChapter) : undefined,
  }));
}

async function searchAnime(
  query: string,
  fetchImpl: typeof fetch,
  signal: AbortSignal,
): Promise<KotoPlayAnime[]> {
  return cached(`browse:${query.toLowerCase()}`, async () => {
    const payload = await fetchJson(
      `${KOTOPLAY_ORIGIN}/data/browse?keyword=${encodeURIComponent(query)}&page=1`,
      fetchImpl,
      signal,
    );
    return animeList(payload);
  });
}

async function animeDetail(
  slug: string,
  fetchImpl: typeof fetch,
  signal: AbortSignal,
): Promise<KotoPlayAnime | null> {
  return cached(`anime:${slug}`, async () => {
    const payload = await fetchJson(
      `${KOTOPLAY_ORIGIN}/data/anime?slug=${encodeURIComponent(slug)}`,
      fetchImpl,
      signal,
    );
    const list = animeList(payload);
    return list.find((anime) => anime.slug === slug) ?? list[0] ?? null;
  });
}

async function findCandidates(
  request: NativeStreamRequest,
  fetchImpl: typeof fetch,
  signal: AbortSignal,
): Promise<KotoPlayAnime[]> {
  const results = await Promise.allSettled(
    searchQueries(request).map((query) => searchAnime(query, fetchImpl, signal)),
  );
  const byId = new Map<number, KotoPlayAnime>();
  for (const result of results) {
    if (result.status !== 'fulfilled') continue;
    for (const anime of result.value) byId.set(anime.id, anime);
  }

  return [...byId.values()]
    .map((anime) => scoreAnime(anime, request))
    .filter((scored): scored is ScoredAnime => scored !== null)
    .sort((left, right) => right.score - left.score)
    .slice(0, CANDIDATE_LIMIT)
    .map((scored) => scored.anime);
}

function chapterEpisode(chapter: KotoPlayChapter): number | null {
  const value = Number.parseFloat(String(chapter.chapter_number).replace(',', '.'));
  return Number.isFinite(value) ? value : null;
}

function findChapter(
  chapters: readonly KotoPlayChapter[],
  request: NativeStreamRequest,
  useAbsolute: boolean,
): KotoPlayChapter | null {
  if (chapters.length === 0) return null;
  if (request.mediaType === 'movie') return chapters[0] ?? null;

  const episode = useAbsolute ? request.absoluteEpisode : (request.episode ?? 1);
  if (typeof episode !== 'number') return null;
  const exact = chapters.find((chapter) => chapterEpisode(chapter) === episode);
  if (exact) return exact;
  if (chapters.length === 1 && episode === 1) return chapters[0] ?? null;
  return null;
}

function chapterSupportsLane(chapter: KotoPlayChapter, lane: MegaplayLane): boolean {
  if (lane === 'sub' && chapter.is_sub === 0) return false;
  if (lane === 'dub' && chapter.is_dub === 0) return false;
  return true;
}

/** Adds the flags the MegaPlay embed needs before it renders the player. */
function megaplayEmbedUrl(value: string): string | null {
  const direct = httpsUrl(value);
  if (!direct) return null;
  try {
    const url = new URL(direct);
    if (!matchesHost(url.hostname, 'megaplay.buzz')) return null;
    for (const [key, item] of Object.entries(MEGAPLAY_PARAMS)) url.searchParams.set(key, item);
    return url.href;
  } catch {
    return null;
  }
}

function directEmbedUrl(
  anime: KotoPlayAnime,
  chapter: KotoPlayChapter,
  lane: MegaplayLane,
): string | null {
  if (chapter.s_id) {
    return megaplayEmbedUrl(
      `${MEGAPLAY_ORIGIN}/stream/s-2/${encodeURIComponent(String(chapter.s_id))}/${lane}`,
    );
  }
  const episode = chapterEpisode(chapter);
  if (anime.mal_id && episode !== null) {
    return megaplayEmbedUrl(
      `${MEGAPLAY_ORIGIN}/stream/mal/${encodeURIComponent(String(anime.mal_id))}/${encodeURIComponent(
        String(episode),
      )}/${lane}`,
    );
  }
  return null;
}

async function serverListEmbedUrl(
  chapter: KotoPlayChapter,
  lane: MegaplayLane,
  fetchImpl: typeof fetch,
  signal: AbortSignal,
): Promise<string | null> {
  const payload = await fetchJson(
    `${KOTOPLAY_ORIGIN}/data/servers?chapter=${encodeURIComponent(String(chapter.id))}`,
    fetchImpl,
    signal,
  );
  if (!isRecord(payload) || !isRecord(payload.servers)) return null;
  const list = payload.servers[lane];
  if (!Array.isArray(list)) return null;

  const links = list
    .map((item) => (isRecord(item) && typeof item.link === 'string' ? httpsUrl(item.link) : null))
    .filter((link): link is string => link !== null);

  // KotoPlay's own menu defaults to the plain Vidstream route; HD-1's `s=tcdn`
  // mirror is less reliable, so keep it only as a fallback.
  const plain = links.find((link) => {
    try {
      return !new URL(link).searchParams.has('s');
    } catch {
      return false;
    }
  });
  return megaplayEmbedUrl(plain ?? links[0] ?? '');
}

export function parseMegaplayFileId(html: string): string | null {
  const playerTag = /<[^>]*\bid=["']megaplay-player["'][^>]*>/i.exec(html)?.[0] ?? '';
  const tagMatch = /\bdata-id=["'](\d+)["']/i.exec(playerTag);
  const fallback = /\bdata-id=["'](\d+)["']/i.exec(html);
  const value = tagMatch?.[1] ?? fallback?.[1];
  return value && Number.isInteger(Number(value)) && Number(value) > 0 ? value : null;
}

/** Decrypts the `enc` payload returned by MegaPlay's `getSources` endpoint. */
export async function decryptMegaplaySources(encrypted: unknown): Promise<string | null> {
  if (typeof encrypted !== 'string' || !encrypted) return null;
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new MegaplayResolveError('Web Crypto is unavailable');

  try {
    const key = await subtle.importKey(
      'raw',
      paddedBytes(SOURCE_ENC_KEY, 32),
      { name: 'AES-CBC' },
      false,
      ['decrypt'],
    );
    const plain = await subtle.decrypt(
      { name: 'AES-CBC', iv: paddedBytes(SOURCE_ENC_IV, 16) },
      key,
      base64UrlBytes(encrypted),
    );
    const payload: unknown = JSON.parse(new TextDecoder().decode(plain));
    if (!isRecord(payload)) return null;

    const file = httpsUrl(payload.file);
    if (!file || /\.(?:mpd|mkv)(?:$|[?#])/i.test(file)) return null;
    return file;
  } catch {
    return null;
  }
}

function payloadImage(payload: unknown): string | null {
  return isRecord(payload) ? httpsUrl(payload.image) : null;
}

/**
 * MegaPlay's player asks `getSources` for `platform=OTHER&st=other` and sends
 * `X-Requested-With: XMLHttpRequest`. The shell injects that marker; the plain
 * platform request is a fallback for files that still reject `st=other`.
 * `Accept` stays CORS-safelisted, so the renderer never pays for a preflight.
 */
async function fetchSourcePayload(
  fileId: string,
  fetchImpl: typeof fetch,
  signal: AbortSignal,
): Promise<unknown> {
  const base = `${MEGAPLAY_ORIGIN}/stream/getSources?id=${encodeURIComponent(fileId)}`;
  const urls = [`${base}&platform=OTHER&st=other`, `${base}&platform=OTHER`];

  for (const url of urls) {
    const response = await fetchImpl(url, {
      headers: { accept: 'application/json, text/javascript, */*; q=0.01' },
      signal,
      cache: 'no-store',
    });
    if (!response.ok) continue;
    try {
      return (await response.json()) as unknown;
    } catch {
      return null;
    }
  }
  return null;
}

async function resolveLane(
  request: NativeStreamRequest,
  lane: MegaplayLane,
  fetchImpl: typeof fetch,
  signal: AbortSignal,
): Promise<NativeStream> {
  const candidates = await findCandidates(request, fetchImpl, signal);
  if (candidates.length === 0) {
    throw new MegaplayResolveError('This title was not found on KotoPlay');
  }

  for (const candidate of candidates) {
    const anime = await animeDetail(candidate.slug, fetchImpl, signal);
    if (!anime || anime.slug !== candidate.slug) continue;

    const marker = seasonFromTitle(anime.title) ?? seasonFromTitle(anime.alternative ?? '');
    const matchesSeasonTitle = request.seasonTitle
      ? titleVariants(anime).some((title) => sameTitle(title, request.seasonTitle ?? ''))
      : false;
    const useAbsolute =
      request.mediaType === 'tv' &&
      (request.season ?? 1) > 1 &&
      marker === null &&
      !matchesSeasonTitle &&
      typeof request.absoluteEpisode === 'number';

    const chapter = findChapter(anime.chapters ?? [], request, useAbsolute);
    if (!chapter) continue;
    if (!chapterSupportsLane(chapter, lane)) continue;

    const embedUrl =
      directEmbedUrl(anime, chapter, lane) ??
      (await serverListEmbedUrl(chapter, lane, fetchImpl, signal));
    if (!embedUrl) continue;

    const html = await fetchText(embedUrl, fetchImpl, signal);
    if (!html) continue;
    const fileId = parseMegaplayFileId(html);
    if (!fileId) continue;

    const payload = await fetchSourcePayload(fileId, fetchImpl, signal);
    if (!isRecord(payload)) continue;

    const file = await decryptMegaplaySources(payload.enc);
    if (!file) continue;

    return {
      url: file,
      sources: [],
      thumbnail: payloadImage(payload),
      lane,
      format: 'hls',
    };
  }

  throw new MegaplayResolveError('No playable MegaPlay source was found for this episode');
}

/** Resolves a KotoPlay episode through MegaPlay for the native player. */
export async function resolveMegaplayStream(
  request: NativeStreamRequest,
  fetchImpl: typeof fetch = fetch,
): Promise<NativeStream> {
  if (!Number.isInteger(request.tmdbId) || request.tmdbId <= 0) {
    throw new MegaplayResolveError('A valid TMDB id is required');
  }
  if (request.mediaType === 'tv') {
    if (!Number.isInteger(request.season) || (request.season ?? 0) <= 0) {
      throw new MegaplayResolveError('A valid season is required');
    }
    if (!Number.isInteger(request.episode) || (request.episode ?? 0) <= 0) {
      throw new MegaplayResolveError('A valid episode is required');
    }
  }

  const requested = request.lane?.trim().toLowerCase() ?? '';
  const forcedLane = requested && requested !== 'auto' ? requested : null;
  if (forcedLane && !MEGAPLAY_SERVERS.some((server) => server.id === forcedLane)) {
    throw new MegaplayResolveError('That MegaPlay audio track is not available');
  }
  const lanes: readonly MegaplayLane[] = forcedLane ? [forcedLane as MegaplayLane] : AUTO_LANES;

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
    throw new MegaplayResolveError();
  } catch (error) {
    if (request.signal?.aborted) throw error;
    if (error instanceof MegaplayResolveError) throw error;
    throw new MegaplayResolveError();
  } finally {
    clearTimeout(timer);
    request.signal?.removeEventListener('abort', abort);
  }
}
