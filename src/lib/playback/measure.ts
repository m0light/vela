import type { LaneMeasurement, Rendition } from './selection';
import type { NativeStream } from './types';

/**
 * Turns a resolved stream into measured rungs.
 *
 * Manifests overclaim, so every rung is priced from bytes: one ranged segment
 * request gives the segment's real size and the link's real throughput. The
 * selector then decides which rung the user's target actually earns.
 *
 * Measurement is deliberately capped — three rungs, two megabytes each — so a
 * probe costs roughly a second and cannot look like scraping.
 */

export interface MeasureOptions {
  fetchImpl?: typeof fetch | undefined;
  signal?: AbortSignal | undefined;
  /** Highest rungs to sample. Default 3. */
  maxRungs?: number | undefined;
  /** Rung the user asked for; sampled even when it falls below `maxRungs`. */
  targetHeight?: number | undefined;
  /** Bytes requested per segment. Default 2 MB. */
  sampleBytes?: number | undefined;
  /** Per-request deadline. Default 8 s. */
  timeoutMs?: number | undefined;
}

export class MeasureError extends Error {
  constructor(message = 'No rung could be measured') {
    super(message);
    this.name = 'MeasureError';
  }
}

const DEFAULT_MAX_RUNGS = 3;
const DEFAULT_SAMPLE_BYTES = 2_000_000;
const DEFAULT_TIMEOUT_MS = 8_000;

interface VariantRef {
  url: string;
  width: number | null;
  height: number | null;
  fps: number | null;
}

interface SegmentRef {
  url: string;
  seconds: number;
}

interface Sample {
  bitrate: number;
  throughput: number;
}

function absolute(url: string, base: string): string | null {
  try {
    const resolved = new URL(url.trim(), base);
    return resolved.protocol === 'https:' ? resolved.href : null;
  } catch {
    return null;
  }
}

/** Rungs declared by a master playlist, in the order the manifest lists them. */
function parseVariants(text: string, baseUrl: string): VariantRef[] {
  const lines = text.split(/\r?\n/);
  const variants: VariantRef[] = [];

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (!line?.startsWith('#EXT-X-STREAM-INF')) continue;

    const next = lines
      .slice(index + 1)
      .find((candidate) => candidate && !candidate.startsWith('#'));
    if (!next) continue;

    const url = absolute(next, baseUrl);
    if (!url) continue;

    const resolution = /RESOLUTION=(\d+)x(\d+)/.exec(line);
    const frameRate = /FRAME-RATE=([\d.]+)/.exec(line);

    variants.push({
      url,
      width: resolution?.[1] ? Number(resolution[1]) : null,
      height: resolution?.[2] ? Number(resolution[2]) : null,
      fps: frameRate?.[1] ? Number(frameRate[1]) : null,
    });
  }

  return variants;
}

/** First media segment in a playlist, with its declared duration. */
function firstSegment(text: string, baseUrl: string): SegmentRef | null {
  const lines = text.split(/\r?\n/);
  let seconds = 0;

  for (const line of lines) {
    const extinf = /^#EXTINF:([\d.]+)/.exec(line);
    if (extinf?.[1]) {
      seconds = Number(extinf[1]);
      continue;
    }
    if (!line || line.startsWith('#')) continue;
    if (seconds <= 0) continue;

    const url = absolute(line, baseUrl);
    if (url) return { url, seconds };
  }

  return null;
}

function heightFromLabel(label: string): number | null {
  const value = label.trim().toLowerCase();
  if (value === '4k' || value === 'uhd') return 2160;
  const match = /^(\d{3,4})p$/.exec(value);
  return match?.[1] ? Number(match[1]) : null;
}

/** Best declared height in `stream.sources`, for playlists without a master. */
function declaredHeight(stream: NativeStream): number | null {
  let best: number | null = null;
  for (const source of stream.sources) {
    const height = heightFromLabel(source.quality);
    if (height !== null && (best === null || height > best)) best = height;
  }
  return best;
}

/**
 * Runs `task` under one deadline that stays armed until the body is consumed.
 * Timing out only the headers is not enough: a provider can send headers and
 * then stall the segment stream forever.
 */
async function withDeadline<T>(
  signal: AbortSignal | undefined,
  timeoutMs: number,
  task: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  const abort = (): void => controller.abort();
  if (signal?.aborted) controller.abort();
  else signal?.addEventListener('abort', abort, { once: true });

  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await task(controller.signal);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

/** Total size of the resource when the server answered a range request. */
function totalBytes(headers: Headers, truncatedAt: number): number | null {
  const range = /\/\s*(\d+)\s*$/.exec(headers.get('content-range') ?? '');
  if (range?.[1]) return Number(range[1]);

  const length = Number(headers.get('content-length') ?? 0);
  if (Number.isFinite(length) && length > truncatedAt) return length;

  return null;
}

/**
 * Prices one segment. `bitrate` uses the full segment size when the server
 * reports it, so a ranged read still yields the real rung bitrate; `throughput`
 * uses only the bytes actually transferred.
 */
async function sampleSegment(
  run: typeof fetch,
  segment: SegmentRef,
  sampleBytes: number,
  signal: AbortSignal | undefined,
  timeoutMs: number,
): Promise<Sample> {
  return withDeadline(signal, timeoutMs, async (deadlineSignal) => {
    const started = Date.now();
    const response = await run(segment.url, {
      headers: {
        accept: '*/*',
        range: `bytes=0-${Math.max(0, sampleBytes - 1)}`,
      },
      signal: deadlineSignal,
    });
    if (!response.ok) throw new MeasureError(`Segment responded ${response.status}`);

    const declared = totalBytes(response.headers, sampleBytes);
    let bytes = 0;

    if (response.body) {
      const reader = response.body.getReader();
      try {
        while (bytes < sampleBytes) {
          const chunk = await reader.read();
          if (chunk.done || !chunk.value) break;
          bytes += chunk.value.byteLength;
        }
      } finally {
        await reader.cancel().catch(() => undefined);
      }
    }

    if (bytes === 0) throw new MeasureError('Segment returned no bytes');

    const elapsed = Math.max(1, Date.now() - started) / 1000;
    const total = declared ?? bytes;
    return {
      bitrate: (total * 8) / segment.seconds,
      throughput: (bytes * 8) / elapsed,
    };
  });
}

async function fetchPlaylist(
  run: typeof fetch,
  url: string,
  signal: AbortSignal | undefined,
  timeoutMs: number,
): Promise<string> {
  return withDeadline(signal, timeoutMs, async (deadlineSignal) => {
    const response = await run(url, {
      headers: { accept: 'application/vnd.apple.mpegurl, application/x-mpegURL, */*' },
      signal: deadlineSignal,
    });
    if (!response.ok) throw new MeasureError(`Playlist responded ${response.status}`);
    return response.text();
  });
}

export async function measureLadder(
  stream: NativeStream,
  options: MeasureOptions = {},
): Promise<LaneMeasurement> {
  const run = options.fetchImpl ?? fetch;
  const maxRungs = options.maxRungs ?? DEFAULT_MAX_RUNGS;
  const sampleBytes = options.sampleBytes ?? DEFAULT_SAMPLE_BYTES;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  const root = await fetchPlaylist(run, stream.url, options.signal, timeoutMs);
  const sorted = parseVariants(root, stream.url)
    .filter((variant): variant is VariantRef & { height: number } => variant.height !== null)
    .sort((left, right) => right.height - left.height);

  const variants = sorted.slice(0, maxRungs);
  // A 720p target on a five-rung ladder must be measured too, otherwise the
  // selector sees only rungs above it and ranks the lane as an overshoot.
  const target = options.targetHeight ?? 0;
  if (target > 0) {
    const atOrBelow = sorted.find((variant) => variant.height <= target);
    if (atOrBelow && !variants.includes(atOrBelow)) variants.push(atOrBelow);
    variants.sort((left, right) => right.height - left.height);
  }

  const targets =
    variants.length > 0
      ? variants
      : [
          {
            url: stream.url,
            width: null,
            height: declaredHeight(stream),
            fps: null,
            playlist: root,
          },
        ];

  const renditions: Rendition[] = [];
  let throughput = 0;

  for (const target of targets) {
    if (target.height === null) continue;
    try {
      const playlist =
        'playlist' in target
          ? target.playlist
          : await fetchPlaylist(run, target.url, options.signal, timeoutMs);
      const segment = firstSegment(playlist, target.url);
      if (!segment) continue;

      const sample = await sampleSegment(run, segment, sampleBytes, options.signal, timeoutMs);
      const width = target.width ?? Math.round((target.height * 16) / 9);
      renditions.push({
        width,
        height: target.height,
        bitrate: Math.round(sample.bitrate),
        ...(target.fps === null ? {} : { fps: target.fps }),
      });
      throughput = Math.max(throughput, sample.throughput);
    } catch (error) {
      if (options.signal?.aborted) throw error;
      // One dead rung must not discard the rungs that answered.
    }
  }

  if (renditions.length === 0) throw new MeasureError();

  return {
    renditions,
    throughput: Math.round(throughput),
    measuredAt: Date.now(),
  };
}
