/**
 * The timeline's view of playback. The HTML engine reads a `<video>`; the
 * native engine reads ExoPlayer's position events. Both push the same clock,
 * so the Thumbs Dock and subtitle overlay never touch an `HTMLVideoElement`.
 */

export interface BufferedRange {
  /** Fraction of the duration, 0–1. */
  start: number;
  /** Fraction of the duration, 0–1. */
  end: number;
}

export interface VideoProgress {
  current: number;
  duration: number;
  buffered: readonly BufferedRange[];
}

export interface PlaybackClock {
  read(): VideoProgress;
  subscribe(listener: () => void): () => void;
  /** True while playback is stopped, buffering or ended. */
  isPaused(): boolean;
}
