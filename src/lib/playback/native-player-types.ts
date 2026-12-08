/**
 * Wire contract for a shell-owned native media engine.
 *
 * The Android shell currently implements this with ExoPlayer; the iOS shell
 * will map it to AVPlayer. The renderer's browser engine never uses these
 * types, so they stay free of DOM dependencies.
 */

export interface NativePlayerTrack {
  id: string;
  label: string;
  language: string | null;
  /** True for the track the engine is currently rendering. */
  selected: boolean;
  /** True when the track only carries forced (foreign-dialogue) cues. */
  forced: boolean;
}

/** One adaptive video rung the shell's engine can switch to. */
export interface NativePlayerLevel {
  /** Video height in pixels; `0` when the manifest does not declare one. */
  height: number;
  /** Declared bitrate, when the manifest or container provides it. */
  bitrate: number | null;
}

export interface NativePlayerState {
  positionSeconds: number;
  durationSeconds: number;
  playing: boolean;
  /** The user's play/pause intent, even while buffering. */
  playWhenReady: boolean;
  bufferedEndSeconds: number;
  videoHeight: number | null;
}

export type NativePlayerEvent =
  | ({ type: 'position' } & NativePlayerState)
  | { type: 'ended'; positionSeconds: number }
  | { type: 'error'; message: string | null; positionSeconds: number }
  | { type: 'tracks'; audio: NativePlayerTrack[]; subtitles: NativePlayerTrack[] }
  | {
      /**
       * The engine's current embedded cue set. `presentationTimeSeconds` is
       * media time; an empty `text` closes the previous cue interval.
       */
      type: 'cues';
      presentationTimeSeconds: number;
      text: string;
    }
  | {
      type: 'levels';
      levels: NativePlayerLevel[];
      /** The pinned height, or `null` while adaptive selection is in charge. */
      selectedHeight: number | null;
    };

export interface NativePlayerOpenRequest {
  stream: string;
  format: 'hls' | 'dash' | 'file';
  startAtSeconds: number;
  autoplay: boolean;
  /** Provider id, for diagnostics and future native header rules. */
  server: string | null;
  /** Headers for every media request, used as the fallback rule. */
  headers?: Record<string, string> | undefined;
  /** Per-host header overrides, first match wins. */
  headerRules?: NativeHeaderRule[] | undefined;
  title?: string | undefined;
  artworkUrl?: string | null | undefined;
}

/** A provider header override for hosts that need a different referer. */
export interface NativeHeaderRule {
  /** Hostname or parent domain; matches exact and `*.host`. */
  host: string;
  /** Optional path prefix; the manifest/segment path must start with it. */
  pathPrefix?: string | undefined;
  headers: Record<string, string>;
}
