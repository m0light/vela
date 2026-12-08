import { VSEMBED_SERVERS } from './provider-declarations';
import type { NativeStream, NativeStreamRequest } from './types';

export { VSEMBED_SERVERS };

/**
 * VsEmbed (`vsembed.ru`) wraps a second-stage player on
 * `stellarconductornexus.com`. The wrapper answers `/vs_src.php` with a signed
 * landing URL; the landing page mints a player URL, and the player page embeds
 * a single-use API token. The stream API then returns HLS playlists that need a
 * per-host `/generate.php` token.
 *
 * The playlist route `/pl/<id>` does not stamp that token onto the variant and
 * segment URLs, so it cannot be handed to hls.js as-is. VsEmbed's iOS route
 * (`/pli/<id>/master.m3u8`) does stamp the token into the whole playlist chain,
 * which is what this resolver returns.
 *
 * These endpoints only answer their own page as the referer/origin. The rule
 * is declared in `provider-declarations.ts`; the shell injects those headers
 * and relaxes the CORS responses while a native stream is open.
 */
const VSEMBED_ORIGIN = 'https://vsembed.ru';
const STELLAR_ORIGIN = 'https://stellarconductornexus.com';
const STELLAR_HOST = 'stellarconductornexus.com';
const RESOLVE_TIMEOUT_MS = 25_000;

export class VsembedResolveError extends Error {
  constructor(message = 'No playable source was found for this title') {
    super(message);
    this.name = 'VsembedResolveError';
  }
}

export interface VsembedPlayerConfig {
  mediaType?: string | undefined;
  api?: string | undefined;
  metaApi?: string | undefined;
  streamBase?: string | undefined;
  apiToken?: string | undefined;
}

interface VsembedWasmExports {
  memory: WebAssembly.Memory;
  alloc: (length: number) => number;
  decrypt: (pointer: number, length: number) => number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function matchesHost(host: string, allowed: string): boolean {
  return host === allowed || host.endsWith(`.${allowed}`);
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

function stellarUrl(value: unknown, base: string = STELLAR_ORIGIN): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const url = new URL(value, base);
    return url.protocol === 'https:' && matchesHost(url.hostname, STELLAR_HOST) ? url.href : null;
  } catch {
    return null;
  }
}

function parseWindowJson<T>(html: string, name: string): T | null {
  const pattern = new RegExp(`window\\.${name}\\s*=\\s*(\\{[\\s\\S]*?\\});`);
  const match = html.match(pattern);
  if (!match?.[1]) return null;
  try {
    return JSON.parse(match[1]) as T;
  } catch {
    return null;
  }
}

/** Parses the `{ src }` body returned by `/vs_src.php`. */
export function parseVsembedEmbedSrc(payload: unknown): string | null {
  if (!isRecord(payload)) return null;
  return stellarUrl(payload.src, `${VSEMBED_ORIGIN}/`);
}

/** Parses the second-stage player URL from the Stellar landing page. */
export function parseVsembedPlayerUrl(html: string): string | null {
  const config = parseWindowJson<{ playerUrl?: unknown }>(html, 'CFG');
  if (!config) return null;
  return stellarUrl(config.playerUrl);
}

/** Parses the player page's `window.CONFIG` object. */
export function parseVsembedPlayerConfig(html: string): VsembedPlayerConfig | null {
  const config = parseWindowJson<VsembedPlayerConfig>(html, 'CONFIG');
  if (!config) return null;
  return config;
}

function streamUrlList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const streams: string[] = [];
  for (const item of value) {
    const url = httpsUrl(item);
    if (!url || seen.has(url)) continue;
    // The native player cannot take DASH or raw Matroska files.
    if (/\.(?:mpd|mkv)(?:$|[?#])/i.test(url)) continue;
    seen.add(url);
    streams.push(url);
  }
  return streams;
}

/** Reads the stream list from an already-decrypted API body. */
export function parseVsembedStreams(payload: unknown): string[] {
  if (!isRecord(payload)) return [];
  const code = payload.status_code ?? payload.status;
  if (code !== undefined && String(code) !== '200') return [];
  if (!isRecord(payload.data)) return [];
  return streamUrlList(payload.data.stream_urls);
}

function base64Bytes(value: string): Uint8Array {
  const binary = atob(value.replace(/\s+/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

async function wasmBytes(
  vs: Record<string, unknown>,
  fetchImpl: typeof fetch,
  signal: AbortSignal | undefined,
): Promise<Uint8Array | null> {
  if (typeof vs.wasm_url === 'string') {
    const url = httpsUrl(vs.wasm_url);
    if (!url) return null;
    const response = await fetchImpl(url, { signal: signal ?? null, cache: 'no-store' });
    if (!response.ok) return null;
    return new Uint8Array(await response.arrayBuffer());
  }
  if (typeof vs.wasm === 'string') {
    return base64Bytes(vs.wasm);
  }
  return null;
}

/**
 * Decrypts a protected `stream_urls` string. The API ships a small
 * per-window WebAssembly decryptor (either inline or via `wasm_url`) whose
 * ciphertext layout is `nonce[12] || ciphertext`; its `decrypt` export writes
 * the plaintext back at `pointer + 12`.
 */
export async function decryptVsembedStreamUrls(
  payload: unknown,
  fetchImpl: typeof fetch = fetch,
  signal: AbortSignal | undefined = undefined,
): Promise<string[]> {
  if (!isRecord(payload) || !isRecord(payload.data)) return [];
  const encrypted = payload.data.stream_urls;
  if (Array.isArray(encrypted)) return streamUrlList(encrypted);
  if (typeof encrypted !== 'string' || !isRecord(payload.vs)) return [];

  try {
    const bytes = await wasmBytes(payload.vs, fetchImpl, signal);
    if (!bytes) return [];
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const module = await WebAssembly.compile(copy.buffer);
    const instance = await WebAssembly.instantiate(module, {});
    const exports = instance.exports as unknown as VsembedWasmExports;
    if (typeof exports.alloc !== 'function' || typeof exports.decrypt !== 'function') {
      return [];
    }
    const buffer = exports.memory?.buffer;
    if (!buffer || typeof buffer.byteLength !== 'number') return [];

    const encoded = base64Bytes(encrypted);
    const pointer = exports.alloc(encoded.length);
    new Uint8Array(buffer, pointer, encoded.length).set(encoded);
    const length = exports.decrypt(pointer, encoded.length);
    if (!Number.isInteger(length) || length <= 0) return [];
    const plain = new TextDecoder().decode(new Uint8Array(buffer, pointer + 12, length));
    return streamUrlList(plain.split(/\r?\n/));
  } catch (error) {
    if (signal?.aborted) throw error;
    return [];
  }
}

/**
 * `/pl/<id>` playlists need a token on every request, which hls.js cannot add.
 * The `/pli/<id>/master.m3u8` route bakes the token into the variant and
 * segment URLs, so hand that to the native player instead.
 */
export function buildVsembedPlaylistUrl(streamUrl: string, token: string): string | null {
  const url = httpsUrl(streamUrl);
  if (!url || !token) return null;
  try {
    const parsed = new URL(url);
    const match = parsed.pathname.match(/^\/pl\/([A-Za-z0-9_-]{40,160})(?:\/master\.m3u8)?\/?$/);
    if (!match?.[1]) return null;
    parsed.pathname = `/pli/${match[1]}/master.m3u8`;
    parsed.searchParams.set('token', token);
    return parsed.href;
  } catch {
    return null;
  }
}

function sourceUrl(request: NativeStreamRequest): string {
  const params = new URLSearchParams({ type: request.mediaType, id: String(request.tmdbId) });
  if (request.mediaType === 'tv') {
    params.set('s', String(request.season ?? 1));
    params.set('e', String(request.episode ?? 1));
  }
  return `${VSEMBED_ORIGIN}/vs_src.php?${params.toString()}`;
}

function apiUrl(
  config: VsembedPlayerConfig,
  request: NativeStreamRequest,
  host: string | null,
): string | null {
  let url = request.mediaType === 'tv' ? config.streamBase : config.api;
  if (typeof url !== 'string') return null;

  if (request.mediaType === 'tv') {
    url += `&season=${request.season ?? 1}&episode=${request.episode ?? 1}&stream_urls`;
  }
  if (host) {
    try {
      const parsed = new URL(url);
      parsed.host = host;
      url = parsed.href;
    } catch {
      return null;
    }
  }
  url += (url.includes('?') ? '&' : '?') + 'api_token=' + encodeURIComponent(config.apiToken ?? '');
  return httpsUrl(url);
}

function metaHost(payload: unknown): string | null {
  if (!isRecord(payload) || !isRecord(payload.data)) return null;
  const host = payload.data.stream_urls_api_host;
  return typeof host === 'string' && /^[a-z0-9.-]+(?::\d+)?$/i.test(host) ? host : null;
}

function backdrop(payload: unknown): string | null {
  if (!isRecord(payload) || !isRecord(payload.data)) return null;
  return httpsUrl(payload.data.backdrop);
}

async function fetchText(
  url: string,
  fetchImpl: typeof fetch,
  signal: AbortSignal,
  accept: string,
): Promise<string | null> {
  const response = await fetchImpl(url, {
    headers: { accept },
    signal,
    cache: 'no-store',
  });
  return response.ok ? response.text() : null;
}

function parseJson(text: string | null): unknown {
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

function cleanToken(value: string | null): string | null {
  if (!value) return null;
  const token = value.trim();
  if (!token || token.length > 4096 || /\s/.test(token) || /[<>]/.test(token)) return null;
  return token;
}

function parseToken(text: string | null): string | null {
  if (!text) return null;
  const value = text.trim();
  if (value.startsWith('{') || value.startsWith('[')) {
    try {
      const payload = JSON.parse(value) as unknown;
      if (typeof payload === 'string') return cleanToken(payload);
      if (isRecord(payload)) {
        for (const key of ['token', 'data', 'string', 'result']) {
          const candidate = payload[key];
          if (typeof candidate === 'string') return cleanToken(candidate);
        }
      }
      return null;
    } catch {
      return null;
    }
  }
  return cleanToken(value);
}

async function streamToken(
  origin: string,
  apiToken: string,
  fetchImpl: typeof fetch,
  signal: AbortSignal,
): Promise<string | null> {
  const url = `${origin}/generate.php?api_token=${encodeURIComponent(apiToken)}`;
  return parseToken(await fetchText(url, fetchImpl, signal, '*/*'));
}

async function resolveChain(
  request: NativeStreamRequest,
  fetchImpl: typeof fetch,
  signal: AbortSignal,
  forcedLane: string | null,
): Promise<NativeStream> {
  const source = await fetchText(sourceUrl(request), fetchImpl, signal, 'application/json');
  const landingUrl = parseVsembedEmbedSrc(parseJson(source));
  if (!landingUrl) {
    throw new VsembedResolveError('VsEmbed did not return an embed page');
  }

  const landing = await fetchText(landingUrl, fetchImpl, signal, 'text/html,application/xhtml+xml');
  const playerUrl = parseVsembedPlayerUrl(landing ?? '');
  if (!playerUrl) {
    throw new VsembedResolveError('VsEmbed did not return a player page');
  }

  const player = await fetchText(playerUrl, fetchImpl, signal, 'text/html,application/xhtml+xml');
  const config = parseVsembedPlayerConfig(player ?? '');
  if (!config?.apiToken) {
    throw new VsembedResolveError('VsEmbed did not return a player token');
  }

  const metaUrl = config.metaApi ? httpsUrl(config.metaApi) : null;
  const meta = metaUrl
    ? parseJson(await fetchText(metaUrl, fetchImpl, signal, 'application/json'))
    : null;

  const url = apiUrl(config, request, metaHost(meta));
  if (!url) {
    throw new VsembedResolveError('VsEmbed did not return a stream endpoint');
  }

  const payload = parseJson(await fetchText(url, fetchImpl, signal, 'application/json'));
  let streams = parseVsembedStreams(payload);
  if (streams.length === 0) {
    streams = await decryptVsembedStreamUrls(payload, fetchImpl, signal);
  }
  if (streams.length === 0) {
    throw new VsembedResolveError();
  }

  const mirrors = streams.slice(0, 2);
  const indexes = forcedLane === 'server-2' ? [1] : forcedLane === 'server-1' ? [0] : [0, 1];
  for (const index of indexes) {
    const stream = mirrors[index];
    if (!stream) continue;
    const origin = new URL(stream).origin;
    const token = await streamToken(origin, config.apiToken, fetchImpl, signal);
    const playlist = token ? buildVsembedPlaylistUrl(stream, token) : null;
    if (!playlist) continue;

    // A 403/HTML response here means the token or headers were rejected; try
    // the mirror instead of handing the player a dead manifest.
    const manifest = await fetchText(
      playlist,
      fetchImpl,
      signal,
      'application/vnd.apple.mpegurl,application/x-mpegURL,*/*',
    );
    if (manifest?.trimStart().startsWith('#EXTM3U')) {
      return {
        url: playlist,
        sources: [],
        thumbnail: backdrop(payload),
        lane: `server-${index + 1}`,
        format: 'hls',
      };
    }
  }

  throw new VsembedResolveError();
}

/** Resolves a VsEmbed stream for a movie or episode. */
export async function resolveVsembedStream(
  request: NativeStreamRequest,
  fetchImpl: typeof fetch = fetch,
): Promise<NativeStream> {
  if (!Number.isInteger(request.tmdbId) || request.tmdbId <= 0) {
    throw new VsembedResolveError('A valid TMDB id is required');
  }
  if (request.mediaType === 'tv') {
    if (!Number.isInteger(request.season) || (request.season ?? 0) <= 0) {
      throw new VsembedResolveError('A valid season is required');
    }
    if (!Number.isInteger(request.episode) || (request.episode ?? 0) <= 0) {
      throw new VsembedResolveError('A valid episode is required');
    }
  }

  const requested = request.lane?.trim().toLowerCase() ?? '';
  const forcedLane = requested && requested !== 'auto' ? requested : null;
  if (forcedLane && !VSEMBED_SERVERS.some((server) => server.id === forcedLane)) {
    throw new VsembedResolveError('That VsEmbed server is not available');
  }

  const controller = new AbortController();
  const abort = (): void => controller.abort();
  if (request.signal) {
    if (request.signal.aborted) controller.abort();
    else request.signal.addEventListener('abort', abort, { once: true });
  }
  const timer = setTimeout(() => controller.abort(), RESOLVE_TIMEOUT_MS);

  try {
    return await resolveChain(request, fetchImpl, controller.signal, forcedLane);
  } catch (error) {
    if (request.signal?.aborted) throw error;
    if (error instanceof VsembedResolveError) throw error;
    throw new VsembedResolveError();
  } finally {
    clearTimeout(timer);
    request.signal?.removeEventListener('abort', abort);
  }
}
