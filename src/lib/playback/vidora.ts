import type { NativeSource, NativeStream } from './types';

/**
 * VidPrime and VidSpark expose the same small `/api/vidora` JSON API. Each
 * provider has its own host and public player key, and VidSpark resolves a
 * single source while VidPrime exposes named lanes. The parsing and request
 * timeout therefore live here, not in either provider.
 */
const DEFAULT_TIMEOUT_MS = 8_000;

export interface VidoraFetchOptions {
  url: string;
  playerKey: string;
  lane: string | null;
  fetchImpl: typeof fetch;
  signal?: AbortSignal | undefined;
  timeoutMs?: number | undefined;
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

/** The Prime lane is DASH behind an extensionless proxy path (`/dash-mpd`). */
function isDashUrl(url: string): boolean {
  if (/\.mpd(?:$|[?#])/i.test(url)) return true;
  try {
    return /\/dash[-_/]/i.test(new URL(url).pathname);
  } catch {
    return false;
  }
}

function parseQualities(raw: unknown): NativeSource[] {
  if (!Array.isArray(raw)) return [];
  const sources: NativeSource[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const url = httpsUrl(item.url);
    if (!url || seen.has(url)) continue;
    const height =
      typeof item.height === 'number' && Number.isFinite(item.height) ? item.height : 0;
    seen.add(url);
    sources.push({ quality: height > 0 ? `${height}p` : 'auto', url });
  }
  return sources;
}

/** Turns a Vidora JSON body into the small shape the native player consumes. */
export function parseVidoraStream(raw: unknown, lane: string | null): NativeStream | null {
  if (!isRecord(raw) || raw.result !== true) return null;

  const sources = Array.isArray(raw.sources) ? raw.sources : [];
  for (const source of sources) {
    if (!isRecord(source)) continue;
    const url = httpsUrl(source.url);
    if (!url) continue;
    const dash = isDashUrl(url);
    // The native player is HLS/DASH/MP4 only; do not hand it a raw Matroska file.
    if (!dash && /\.mkv(?:$|[?#])/i.test(url)) continue;

    return {
      url,
      sources: parseQualities(source.qualities),
      thumbnail: null,
      lane,
      format: dash ? 'dash' : 'hls',
    };
  }

  return null;
}

/**
 * One Vidora request with a timeout. A 502/504 means the provider does not
 * carry the title; without the timeout those requests would block on the
 * provider's slow failure path.
 */
export async function fetchVidoraStream(options: VidoraFetchOptions): Promise<NativeStream | null> {
  const { url, playerKey, lane, fetchImpl, signal } = options;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const controller = new AbortController();
  const abort = (): void => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', abort, { once: true });
  }
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchImpl(url, {
      headers: {
        accept: 'application/json, text/plain, */*',
        'x-player-key': playerKey,
      },
      signal: controller.signal,
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as unknown;
    return parseVidoraStream(payload, lane);
  } catch (error) {
    if (signal?.aborted) throw error;
    return null;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}
