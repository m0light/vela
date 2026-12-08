import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PlaybackClock, VideoProgress } from '@/lib/playback/clock';
import type { PlayerDisplayMode } from '@/lib/playback/display-mode';
import type { NativeCueInterval, NativeCueTimeline } from '@/lib/playback/native-cues';
import type {
  NativePlayerEvent,
  NativePlayerLevel,
  NativePlayerOpenRequest,
  NativePlayerTrack,
} from '@/lib/playback/native-player-types';
import type { PlayerAdapter } from '@/lib/platform/types';

/**
 * The renderer side of a shell-owned media engine.
 *
 * The adapter only carries commands and events; this hook owns the small
 * amount of state the chrome needs. Position is intentionally kept out of
 * React state: the clock interpolates between engine events, so a playing
 * film does not re-render the player tree four times a second.
 */

export interface NativePlaybackState {
  ready: boolean;
  /** The user's play/pause intent, even while the engine buffers. */
  playing: boolean;
  waiting: boolean;
  ended: boolean;
  duration: number;
  videoHeight: number | null;
  /** Adaptive rungs the engine reports; empty until the manifest is parsed. */
  levels: NativePlayerLevel[];
  /** The height the user pinned, or `null` while the engine adapts. */
  qualityHeight: number | null;
  audioTracks: NativePlayerTrack[];
  subtitleTracks: NativePlayerTrack[];
  error: string | null;
}

interface ClockState {
  position: number;
  duration: number;
  bufferedEnd: number;
  playing: boolean;
  updatedAt: number;
  ended: boolean;
}

export interface UseNativePlaybackOptions {
  adapter: PlayerAdapter | null;
  request: NativePlayerOpenRequest | null;
  /** Bumped to force a fresh `open` for the same request (retry). */
  attempt?: number | undefined;
  onProgress?: ((position: number, duration: number, final: boolean) => void) | undefined;
  onEnded?: (() => void) | undefined;
  onError?: ((message: string | null, position: number) => void) | undefined;
}

export interface NativePlayback {
  state: NativePlaybackState;
  clock: PlaybackClock;
  /** Embedded cue ranges, kept out of React state. */
  cues: NativeCueTimeline;
  play: () => void;
  pause: () => void;
  seek: (seconds: number) => void;
  setVolume: (volume: number, muted: boolean) => void;
  setRate: (rate: number) => void;
  setQuality: (height: number | 'auto') => void;
  setDisplayMode: (mode: PlayerDisplayMode) => void;
  setAudio: (trackId: string | null) => void;
  setSubtitle: (trackId: string | null) => void;
}

const INITIAL_STATE: NativePlaybackState = {
  ready: false,
  playing: false,
  waiting: false,
  ended: false,
  duration: 0,
  videoHeight: null,
  levels: [],
  qualityHeight: null,
  audioTracks: [],
  subtitleTracks: [],
  error: null,
};

const REPORT_INTERVAL_MS = 5000;
/** Enough history for a late offset; older cues are never on screen again. */
const MAX_CUE_INTERVALS = 400;

function readClock(state: ClockState): VideoProgress {
  const duration = state.duration > 0 ? state.duration : 0;
  const position = state.playing
    ? Math.min(
        duration > 0 ? duration : Number.POSITIVE_INFINITY,
        state.position + (performance.now() - state.updatedAt) / 1000,
      )
    : state.position;
  const buffered =
    duration > 0 && state.bufferedEnd > 0
      ? [{ start: 0, end: Math.min(1, state.bufferedEnd / duration) }]
      : [];
  return { current: Math.max(0, position), duration, buffered };
}

function sameState(left: NativePlaybackState, right: NativePlaybackState): boolean {
  return (
    left.ready === right.ready &&
    left.playing === right.playing &&
    left.waiting === right.waiting &&
    left.ended === right.ended &&
    left.duration === right.duration &&
    left.videoHeight === right.videoHeight &&
    left.levels === right.levels &&
    left.qualityHeight === right.qualityHeight &&
    left.audioTracks === right.audioTracks &&
    left.subtitleTracks === right.subtitleTracks &&
    left.error === right.error
  );
}

export function useNativePlayback({
  adapter,
  request,
  attempt = 0,
  onProgress,
  onEnded,
  onError,
}: UseNativePlaybackOptions): NativePlayback {
  const [state, setState] = useState<NativePlaybackState>(INITIAL_STATE);
  const stateRef = useRef(state);
  const clockRef = useRef<ClockState>({
    position: 0,
    duration: 0,
    bufferedEnd: 0,
    playing: false,
    updatedAt: performance.now(),
    ended: false,
  });
  const listenersRef = useRef(new Set<() => void>());
  const cueIntervalsRef = useRef<NativeCueInterval[]>([]);
  const cueListenersRef = useRef(new Set<() => void>());
  const lastReportRef = useRef(0);
  const intentRef = useRef<'play' | 'pause' | null>(null);
  const openedRef = useRef(false);
  const volumeRef = useRef({ volume: 1, muted: false });
  const rateRef = useRef(1);
  const displayModeRef = useRef<PlayerDisplayMode>('fit');
  const progressRef = useRef(onProgress);
  const endedRef = useRef(onEnded);
  const errorRef = useRef(onError);
  progressRef.current = onProgress;
  endedRef.current = onEnded;
  errorRef.current = onError;

  const publish = useCallback((patch: Partial<NativePlaybackState>): void => {
    const next = { ...stateRef.current, ...patch };
    if (sameState(stateRef.current, next)) return;
    stateRef.current = next;
    setState(next);
  }, []);

  const notifyClock = useCallback((): void => {
    for (const listener of listenersRef.current) listener();
  }, []);

  const notifyCues = useCallback((): void => {
    for (const listener of cueListenersRef.current) listener();
  }, []);

  const resetCues = useCallback((): void => {
    if (cueIntervalsRef.current.length === 0) return;
    cueIntervalsRef.current = [];
    notifyCues();
  }, [notifyCues]);

  const maybeReport = useCallback((position: number, duration: number, final = false): void => {
    const report = progressRef.current;
    if (!report || duration <= 0) return;
    const now = Date.now();
    if (!final && now - lastReportRef.current < REPORT_INTERVAL_MS) return;
    lastReportRef.current = now;
    report(position, duration, final);
  }, []);

  const clock = useMemo<PlaybackClock>(
    () => ({
      read: () => readClock(clockRef.current),
      subscribe: (listener) => {
        listenersRef.current.add(listener);
        return () => {
          listenersRef.current.delete(listener);
        };
      },
      isPaused: () => !clockRef.current.playing,
    }),
    [],
  );

  const cues = useMemo<NativeCueTimeline>(
    () => ({
      read: () => cueIntervalsRef.current,
      subscribe: (listener) => {
        cueListenersRef.current.add(listener);
        return () => {
          cueListenersRef.current.delete(listener);
        };
      },
    }),
    [],
  );

  useEffect(() => {
    if (!adapter || !request) return;

    let active = true;
    let unsubscribe: (() => void) | null = null;
    const openedAt = performance.now();
    clockRef.current = {
      position: request.startAtSeconds,
      duration: 0,
      bufferedEnd: 0,
      playing: false,
      updatedAt: openedAt,
      ended: false,
    };
    lastReportRef.current = 0;
    openedRef.current = false;
    intentRef.current = null;
    resetCues();
    publish(INITIAL_STATE);
    notifyClock();

    const handle = (event: NativePlayerEvent): void => {
      if (!active) return;
      if (event.type === 'position') {
        const now = performance.now();
        const clockState = clockRef.current;
        clockState.position = event.positionSeconds;
        clockState.duration = event.durationSeconds;
        clockState.bufferedEnd = event.bufferedEndSeconds;
        clockState.playing = event.playing;
        clockState.updatedAt = now;
        clockState.ended = false;
        notifyClock();

        // The engine confirms a command one event later. Until it does, the
        // user's latest intent wins so an in-flight buffering event cannot
        // snap the button back or leave the buffering label stuck.
        let playWhenReady = event.playWhenReady ?? event.playing;
        if (intentRef.current === 'play') {
          if (playWhenReady) intentRef.current = null;
          else playWhenReady = true;
        } else if (intentRef.current === 'pause') {
          if (!playWhenReady) intentRef.current = null;
          else playWhenReady = false;
        }
        const waiting = playWhenReady && !event.playing;
        // Every engine position means the surface has produced a frame; do
        // not gate readiness on a one-shot flag that can be lost across a
        // re-open or a batching boundary.
        publish({
          ready: true,
          playing: playWhenReady,
          waiting,
          ended: false,
          duration: event.durationSeconds,
          videoHeight: event.videoHeight,
          error: null,
        });
        maybeReport(event.positionSeconds, event.durationSeconds);
        return;
      }

      if (event.type === 'ended') {
        intentRef.current = null;
        const clockState = clockRef.current;
        clockState.position = event.positionSeconds;
        clockState.playing = false;
        clockState.updatedAt = performance.now();
        clockState.ended = true;
        notifyClock();
        maybeReport(event.positionSeconds, clockState.duration, true);
        publish({ playing: false, waiting: false, ended: true });
        endedRef.current?.();
        return;
      }

      if (event.type === 'levels') {
        publish({ levels: event.levels, qualityHeight: event.selectedHeight });
        return;
      }

      if (event.type === 'tracks') {
        publish({ audioTracks: event.audio, subtitleTracks: event.subtitles });
        return;
      }

      if (event.type === 'cues') {
        const intervals = cueIntervalsRef.current;
        const open = intervals[intervals.length - 1];
        if (open && open.end === Number.POSITIVE_INFINITY) {
          open.end = Math.max(open.start, event.presentationTimeSeconds);
        }
        const text = event.text.trim();
        if (text) {
          intervals.push({
            start: event.presentationTimeSeconds,
            end: Number.POSITIVE_INFINITY,
            text,
          });
          if (intervals.length > MAX_CUE_INTERVALS) {
            intervals.splice(0, intervals.length - MAX_CUE_INTERVALS);
          }
        }
        notifyCues();
        return;
      }

      if (event.type === 'error') {
        intentRef.current = null;
        const clockState = clockRef.current;
        clockState.playing = false;
        clockState.updatedAt = performance.now();
        notifyClock();
        publish({ playing: false, waiting: false, error: event.message });
        errorRef.current?.(event.message, event.positionSeconds);
      }
    };

    void (async () => {
      try {
        unsubscribe = await adapter.onEvent(handle);
        if (!active) {
          unsubscribe();
          return;
        }
        await adapter.open(request);
        if (!active) return;
        openedRef.current = true;
        await adapter.setDisplayMode(displayModeRef.current);
        const volume = volumeRef.current;
        await adapter.setVolume(volume.volume, volume.muted);
        await adapter.setRate(rateRef.current);
      } catch (error) {
        if (!active) return;
        const message = error instanceof Error ? error.message : String(error);
        publish({ error: message, playing: false, waiting: false });
        errorRef.current?.(message, clockRef.current.position);
      }
    })();

    return () => {
      active = false;
      const clockState = clockRef.current;
      maybeReport(readClock(clockState).current, clockState.duration, true);
      unsubscribe?.();
      void adapter.close().catch(() => undefined);
    };
  }, [adapter, attempt, maybeReport, notifyClock, notifyCues, publish, request, resetCues]);

  const play = useCallback((): void => {
    if (!adapter) return;
    const clockState = clockRef.current;
    intentRef.current = 'play';
    clockState.updatedAt = performance.now();
    publish({ playing: true, waiting: !clockState.playing, ended: false });
    void adapter.play().catch(() => undefined);
  }, [adapter, publish]);

  const pause = useCallback((): void => {
    if (!adapter) return;
    const clockState = clockRef.current;
    intentRef.current = 'pause';
    // Freeze the interpolated position now; the engine's next event will
    // confirm it. Without this the clock keeps advancing between the tap and
    // the event that reports the pause.
    clockState.position = readClock(clockState).current;
    clockState.playing = false;
    clockState.updatedAt = performance.now();
    notifyClock();
    publish({ playing: false, waiting: false });
    void adapter.pause().catch(() => undefined);
  }, [adapter, notifyClock, publish]);

  const seek = useCallback(
    (seconds: number): void => {
      const clockState = clockRef.current;
      const target =
        clockState.duration > 0
          ? Math.min(clockState.duration, Math.max(0, seconds))
          : Math.max(0, seconds);
      clockState.position = target;
      clockState.updatedAt = performance.now();
      clockState.ended = false;
      resetCues();
      notifyClock();
      if (adapter) void adapter.seek(target).catch(() => undefined);
    },
    [adapter, notifyClock, resetCues],
  );

  const setVolume = useCallback(
    (volume: number, muted: boolean): void => {
      volumeRef.current = { volume, muted };
      if (adapter && openedRef.current) {
        void adapter.setVolume(volume, muted).catch(() => undefined);
      }
    },
    [adapter],
  );

  const setRate = useCallback(
    (rate: number): void => {
      rateRef.current = rate;
      if (adapter && openedRef.current) {
        void adapter.setRate(rate).catch(() => undefined);
      }
    },
    [adapter],
  );

  const setQuality = useCallback(
    (height: number | 'auto'): void => {
      publish({ qualityHeight: height === 'auto' ? null : height });
      if (adapter && openedRef.current) {
        void adapter.setQuality(height).catch(() => undefined);
      }
    },
    [adapter, publish],
  );

  const setDisplayMode = useCallback(
    (mode: PlayerDisplayMode): void => {
      displayModeRef.current = mode;
      if (adapter && openedRef.current) {
        void adapter.setDisplayMode(mode).catch(() => undefined);
      }
    },
    [adapter],
  );

  const setAudio = useCallback(
    (trackId: string | null): void => {
      if (trackId) {
        publish({
          audioTracks: stateRef.current.audioTracks.map((track) => ({
            ...track,
            selected: track.id === trackId,
          })),
        });
      }
      if (adapter && openedRef.current) {
        void adapter.setAudio(trackId).catch(() => undefined);
      }
    },
    [adapter, publish],
  );

  const setSubtitle = useCallback(
    (trackId: string | null): void => {
      // The engine clears its renderer on a track change; drop the old range
      // immediately so a stale line never paints over the new track.
      resetCues();
      if (adapter && openedRef.current) {
        void adapter.setSubtitle(trackId).catch(() => undefined);
      }
    },
    [adapter, resetCues],
  );

  return {
    state,
    clock,
    cues,
    play,
    pause,
    seek,
    setVolume,
    setRate,
    setQuality,
    setDisplayMode,
    setAudio,
    setSubtitle,
  };
}
