import { VIDNEST_SERVERS } from './provider-declarations';
import type { NativeStream, NativeStreamRequest } from './types';

export { VIDNEST_SERVERS };

/**
 * VidNest resolves titles through `promox.vidnest.fun`. The response is a
 * small JSON envelope whose `d` field is AES-GCM ciphertext keyed by
 * `SHA-256(serverNonce | playerKey)`, with the server nonce returned as `n`.
 * The shell injects VidNest's origin/referer and relaxes the CORS response for
 * the API and the stream workers while a native stream is open.
 *
 * VidNest lists twelve sub-servers in its own player. Their responses are not
 * uniform: some return `{ url }`, others `{ streams }`, `{ sources }`, or a
 * quality map. Several need VidNest's proxy to add a source-specific referer.
 * The config below mirrors the provider's own server menu and transport rules.
 */
const API_ORIGIN = 'https://promox.vidnest.fun';
const PLAYER_KEY = 'K3p8vQ2mX9rL5wZ0fN7bG1sH4tJ6dC9_y8S3wM1nQ5pL2';
const MEGA_PROXY = 'https://megacloud.animanga.fun';
const VIDRIFT_PROXY = 'https://vidrift-cf.money-2.workers.dev';
const REQUEST_TIMEOUT_MS = 10_000;

interface VidnestServerConfig {
  id: string;
  name: string;
  moviePath: string;
  tvPath: string;
  audio: 'original' | 'hindi';
  transport: 'raw' | 'mega' | 'vidrift';
  format: 'hls' | 'file';
}

interface VidnestTransport {
  moviePath: string;
  tvPath: string;
  transport: 'raw' | 'mega' | 'vidrift';
  format: 'hls' | 'file';
}

type VidnestLaneId = (typeof VIDNEST_SERVERS)[number]['id'];

/**
 * Lane ids, names and audio live in the provider declaration. Their transport
 * and route are resolver details, keyed by the same id.
 */
const TRANSPORT: Readonly<Record<VidnestLaneId, VidnestTransport>> = {
  beta: {
    moviePath: '/flixhq/movie',
    tvPath: '/flixhq/tv',
    transport: 'raw',
    format: 'hls',
  },
  lamda: {
    moviePath: '/ophim/movie',
    tvPath: '/ophim/tv',
    transport: 'raw',
    format: 'hls',
  },
  prime: {
    moviePath: '/rpmvid/movie',
    tvPath: '/rpmvid/tv',
    transport: 'mega',
    format: 'hls',
  },
  sigma: {
    moviePath: '/hollymoviehd/movie',
    tvPath: '/hollymoviehd/tv',
    transport: 'mega',
    format: 'hls',
  },
  delta: {
    moviePath: '/allmovies/movie',
    tvPath: '/allmovies/tv',
    transport: 'raw',
    format: 'hls',
  },
  alfa: {
    moviePath: '/onehd/movie',
    tvPath: '/onehd/tv',
    transport: 'vidrift',
    format: 'hls',
  },
  catflix: {
    moviePath: '/yflix/movie',
    tvPath: '/yflix/tv',
    transport: 'raw',
    format: 'hls',
  },
  filxer: {
    moviePath: '/rogflix/movie',
    tvPath: '/rogflix/tv',
    transport: 'raw',
    format: 'hls',
  },
  ophim: {
    moviePath: '/klikxxi/movie',
    tvPath: '/klikxxi/tv',
    transport: 'raw',
    format: 'hls',
  },
  hexa: {
    moviePath: '/vidlink/movie',
    tvPath: '/vidlink/tv',
    transport: 'mega',
    format: 'file',
  },
  zeta: {
    moviePath: '/nextgencloudfabric/movie',
    tvPath: '/nextgencloudfabric/tv',
    transport: 'mega',
    format: 'hls',
  },
  gama: {
    moviePath: '/vidzee/movie',
    tvPath: '/vidzee/tv',
    transport: 'raw',
    format: 'file',
  },
};

const SERVER_CONFIG: readonly VidnestServerConfig[] = VIDNEST_SERVERS.map((server) => ({
  ...server,
  ...TRANSPORT[server.id],
}));

/** Verified lanes first, then every other original-audio lane in the menu. */
const VERIFIED_LANES = ['beta', 'lamda'] as const;
const AUTO_LANES: readonly string[] = [
  ...VERIFIED_LANES,
  ...VIDNEST_SERVERS.filter((server) => server.audio === 'original')
    .map((server) => server.id)
    .filter((id) => !(VERIFIED_LANES as readonly string[]).includes(id)),
];

export class VidnestResolveError extends Error {
  constructor(message = 'No playable source was found for this title') {
    super(message);
    this.name = 'VidnestResolveError';
  }
}

export { PLAYER_KEY as VIDNEST_PLAYER_KEY };

interface Candidate {
  url: string;
  type?: string | undefined;
  quality?: string | undefined;
  language?: string | undefined;
  headers?: Record<string, string> | undefined;
  requiresProxy?: boolean | undefined;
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

function base64UrlBytes(value: string): Uint8Array {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function nonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Exposed for tests; the resolver is the only production caller. */
export async function decryptVidnestPayload(payload: unknown): Promise<unknown> {
  if (!isRecord(payload) || payload.v !== 2 || typeof payload.d !== 'string') {
    return payload;
  }
  if (typeof payload.n !== 'string') {
    throw new VidnestResolveError('VidNest did not return a stream key');
  }

  const keyBytes = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`${payload.n}|${PLAYER_KEY}`),
  );
  const key = await crypto.subtle.importKey('raw', keyBytes, 'AES-GCM', false, ['decrypt']);
  const bytes = base64UrlBytes(payload.d);
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: bytes.slice(0, 12) },
    key,
    bytes.slice(12),
  );
  return JSON.parse(new TextDecoder().decode(plain)) as unknown;
}

function stringRecord(value: unknown): Record<string, string> | undefined {
  if (!isRecord(value)) return undefined;
  const headers: Record<string, string> = {};
  for (const [key, item] of Object.entries(value)) {
    if (typeof item === 'string') headers[key] = item;
  }
  return headers;
}

function candidateFrom(value: unknown, fallbackHeaders?: Record<string, string>): Candidate | null {
  if (!isRecord(value) || typeof value.url !== 'string' || !value.url) return null;
  return {
    url: value.url,
    type: typeof value.type === 'string' ? value.type : undefined,
    quality: typeof value.quality === 'string' ? value.quality : undefined,
    language: typeof value.language === 'string' ? value.language : undefined,
    headers: stringRecord(value.headers) ?? fallbackHeaders,
    requiresProxy: value.requiresProxy === true,
  };
}

function candidatesFrom(raw: unknown): Candidate[] {
  if (!isRecord(raw)) return [];

  const list = Array.isArray(raw.streams)
    ? raw.streams
    : Array.isArray(raw.sources)
      ? raw.sources
      : null;
  if (list) {
    return list
      .map((item) => candidateFrom(item))
      .filter((item): item is Candidate => item !== null);
  }

  if (typeof raw.url === 'string') {
    const single = candidateFrom(raw);
    return single ? [single] : [];
  }

  const data = isRecord(raw.data) ? raw.data : null;
  const stream = data && isRecord(data.stream) ? data.stream : null;
  if (!stream) return [];

  const topHeaders = stringRecord(raw.headers);
  if (typeof stream.playlist === 'string') {
    return [{ url: stream.playlist, type: 'hls', headers: topHeaders }];
  }
  if (isRecord(stream.qualities)) {
    return Object.entries(stream.qualities)
      .filter(([, value]) => isRecord(value) && typeof value.url === 'string')
      .sort(([left], [right]) => Number(right) - Number(left))
      .map(([quality, value]) => {
        const item = value as Record<string, unknown>;
        return {
          url: item.url as string,
          type: typeof item.type === 'string' ? item.type : 'mp4',
          quality,
          headers: stringRecord(item.headers) ?? topHeaders,
          requiresProxy: item.requiresProxy === true,
        };
      });
  }
  return [];
}

function orderCandidates(candidates: readonly Candidate[], lane: string): Candidate[] {
  const ordered = [...candidates];
  const promote = (predicate: (item: Candidate) => boolean): void => {
    const index = ordered.findIndex(predicate);
    if (index > 0) {
      const [item] = ordered.splice(index, 1);
      if (item) ordered.unshift(item);
    }
  };

  if (lane === 'sigma') {
    promote((item) => (item.language ?? '').toUpperCase() === 'GS-25');
  } else if (lane === 'delta') {
    promote((item) => (item.language ?? '').toLowerCase() === 'hindi');
  } else if (lane === 'alfa') {
    promote((item) => ['original', 'multi'].includes((item.language ?? '').toLowerCase()));
  }
  return ordered;
}

function proxyUrl(base: string, url: string, headers: Record<string, string> | undefined): string {
  return `${base}/proxy?url=${encodeURIComponent(url)}&headers=${encodeURIComponent(
    JSON.stringify(headers ?? {}),
  )}`;
}

function streamUrl(config: VidnestServerConfig, candidate: Candidate): string | null {
  let url = candidate.url;
  if (!/^https?:\/\//i.test(url)) {
    if (config.transport !== 'vidrift' || !url.startsWith('/')) return null;
    url = `${VIDRIFT_PROXY}${url}`;
  }

  const direct = httpsUrl(url);
  if (!direct) return null;
  if (config.transport === 'mega') {
    return httpsUrl(proxyUrl(MEGA_PROXY, direct, candidate.headers));
  }
  return direct;
}

/** Turns a decrypted VidNest body into the small shape the player consumes. */
export function parseVidnestStream(raw: unknown, lane: string): NativeStream | null {
  const config = SERVER_CONFIG.find((server) => server.id === lane);
  if (!config) return null;

  const candidates = orderCandidates(candidatesFrom(raw), lane);
  for (const candidate of candidates) {
    const url = streamUrl(config, candidate);
    if (!url) continue;
    return {
      url,
      sources: [],
      thumbnail: null,
      lane,
      format: config.format,
    };
  }
  return null;
}

function sourceUrl(request: NativeStreamRequest, lane: string): string {
  const config = SERVER_CONFIG.find((server) => server.id === lane);
  if (!config) throw new VidnestResolveError('That VidNest server is not available');
  const path = request.mediaType === 'tv' ? config.tvPath : config.moviePath;
  const route =
    request.mediaType === 'tv'
      ? `/${request.tmdbId}/${request.season ?? 1}/${request.episode ?? 1}`
      : `/${request.tmdbId}`;
  return `${API_ORIGIN}${path}${route}?_n=${encodeURIComponent(nonce())}`;
}

async function requestLane(
  url: string,
  fetchImpl: typeof fetch,
  signal: AbortSignal | undefined,
  lane: string,
): Promise<NativeStream | null> {
  const controller = new AbortController();
  const abort = (): void => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', abort, { once: true });
  }
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetchImpl(url, {
      headers: { accept: 'application/json, text/plain, */*' },
      signal: controller.signal,
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as unknown;
    const data = await decryptVidnestPayload(payload);
    return parseVidnestStream(data, lane);
  } catch (error) {
    if (signal?.aborted) throw error;
    return null;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

/** Resolves a VidNest stream for a movie or episode. */
export async function resolveVidnestStream(
  request: NativeStreamRequest,
  fetchImpl: typeof fetch = fetch,
): Promise<NativeStream> {
  if (!Number.isInteger(request.tmdbId) || request.tmdbId <= 0) {
    throw new VidnestResolveError('A valid TMDB id is required');
  }
  if (request.mediaType === 'tv') {
    if (!Number.isInteger(request.season) || (request.season ?? 0) <= 0) {
      throw new VidnestResolveError('A valid season is required');
    }
    if (!Number.isInteger(request.episode) || (request.episode ?? 0) <= 0) {
      throw new VidnestResolveError('A valid episode is required');
    }
  }

  const requested = request.lane?.trim().toLowerCase() ?? '';
  const forcedLane = requested && requested !== 'auto' ? requested : null;
  if (forcedLane && !VIDNEST_SERVERS.some((server) => server.id === forcedLane)) {
    throw new VidnestResolveError('That VidNest server is not available');
  }
  const lanes = forcedLane ? [forcedLane] : AUTO_LANES;

  for (const lane of lanes) {
    const stream = await requestLane(sourceUrl(request, lane), fetchImpl, request.signal, lane);
    if (stream) return stream;
  }

  throw new VidnestResolveError();
}
