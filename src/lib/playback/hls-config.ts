import type { HlsConfig } from 'hls.js';

/**
 * hls.js configuration for Vela's native player.
 *
 * The important part is the transmuxer worker. hls.js's ESM build cannot
 * inline its worker bundle, so `enableWorker` alone silently does nothing in
 * this app; `workerPath` is what actually moves TS demuxing / fMP4 remuxing
 * off the main thread. The worker performs no network I/O — segment requests
 * still go through the shell's fetch loader — so it is safe with the native
 * header bridge.
 *
 * Player-size capping matters on phones: the ABR ladder often advertises 4K
 * renditions a 1080p panel cannot usefully decode. The mobile limits also
 * bound MSE memory so a fast connection cannot buffer ten minutes ahead.
 */

const DESKTOP_BACK_BUFFER_SECONDS = 90;
const NATIVE_BACK_BUFFER_SECONDS = 30;
const DESKTOP_MAX_BUFFER_SECONDS = 600;
const NATIVE_MAX_BUFFER_SECONDS = 90;
const DESKTOP_MAX_BUFFER_BYTES = 60_000_000;
const NATIVE_MAX_BUFFER_BYTES = 40_000_000;

export interface PlayerHlsConfigOptions {
  native: boolean;
  /** Emitted asset URL for `hls.js/dist/hls.worker.js`. */
  workerPath: string;
}

export function playerHlsConfig({
  native,
  workerPath,
}: PlayerHlsConfigOptions): Partial<HlsConfig> {
  return {
    enableWorker: true,
    workerPath,
    // Never select a rendition larger than the element can display.
    capLevelToPlayerSize: true,
    // If the device still cannot decode the chosen rung, step down rather than
    // dropping frames for the rest of the film.
    capLevelOnFPSDrop: native,
    backBufferLength: native ? NATIVE_BACK_BUFFER_SECONDS : DESKTOP_BACK_BUFFER_SECONDS,
    maxMaxBufferLength: native ? NATIVE_MAX_BUFFER_SECONDS : DESKTOP_MAX_BUFFER_SECONDS,
    maxBufferSize: native ? NATIVE_MAX_BUFFER_BYTES : DESKTOP_MAX_BUFFER_BYTES,
  };
}
