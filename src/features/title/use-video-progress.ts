import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { BufferedRange, PlaybackClock, VideoProgress } from '@/lib/playback/clock';

export type { BufferedRange, PlaybackClock, VideoProgress } from '@/lib/playback/clock';

/**
 * Media-element progress for the player chrome.
 *
 * `timeupdate` fires several times a second. When the controls are hidden the
 * seek bar and clock are invisible, so there is nothing to repaint; this hook
 * ignores those events and resynchronises when the controls reappear. That
 * keeps playback from re-rendering the player tree while the video is simply
 * playing.
 */

const EMPTY_RANGES: readonly BufferedRange[] = [];
const EMPTY_PROGRESS: VideoProgress = {
  current: 0,
  duration: 0,
  buffered: EMPTY_RANGES,
};

const CLOCK_EVENTS = [
  'timeupdate',
  'durationchange',
  'progress',
  'seeking',
  'seeked',
  'loadedmetadata',
  'emptied',
  'play',
  'pause',
] as const;

function readBuffered(video: HTMLVideoElement, duration: number): readonly BufferedRange[] {
  if (duration <= 0 || video.buffered.length === 0) return EMPTY_RANGES;

  const ranges: BufferedRange[] = [];
  for (let index = 0; index < video.buffered.length; index += 1) {
    ranges.push({
      start: video.buffered.start(index) / duration,
      end: video.buffered.end(index) / duration,
    });
  }
  return ranges;
}

function readVideo(video: HTMLVideoElement | null): VideoProgress {
  if (!video) return EMPTY_PROGRESS;
  const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
  const current = Number.isFinite(video.currentTime) ? Math.max(0, video.currentTime) : 0;
  return { current, duration, buffered: readBuffered(video, duration) };
}

export function createVideoClock(videoRef: RefObject<HTMLVideoElement | null>): PlaybackClock {
  return {
    read: () => readVideo(videoRef.current),
    subscribe(listener) {
      const video = videoRef.current;
      if (!video) return () => undefined;
      for (const event of CLOCK_EVENTS) video.addEventListener(event, listener);
      return () => {
        for (const event of CLOCK_EVENTS) video.removeEventListener(event, listener);
      };
    },
    isPaused: () => videoRef.current?.paused ?? true,
  };
}

function sameRanges(left: readonly BufferedRange[], right: readonly BufferedRange[]): boolean {
  if (left === right) return true;
  if (left.length !== right.length) return false;
  for (let index = 0; index < left.length; index += 1) {
    const a = left[index];
    const b = right[index];
    if (!a || !b || a.start !== b.start || a.end !== b.end) return false;
  }
  return true;
}

export function usePlaybackProgress(
  clock: PlaybackClock,
  active: boolean,
): VideoProgress & { sync: () => void } {
  const [progress, setProgress] = useState<VideoProgress>(EMPTY_PROGRESS);
  const progressRef = useRef(progress);
  const activeRef = useRef(active);
  activeRef.current = active;

  const read = useCallback(
    (force = false): void => {
      if (!force && !activeRef.current) return;

      const next = clock.read();
      const previous = progressRef.current;

      if (
        !force &&
        previous.current === next.current &&
        previous.duration === next.duration &&
        sameRanges(previous.buffered, next.buffered)
      ) {
        return;
      }

      progressRef.current = next;
      setProgress(next);
    },
    [clock],
  );

  useEffect(() => clock.subscribe(() => read()), [clock, read]);

  useEffect(() => {
    if (active) read(true);
  }, [active, read]);

  const sync = useCallback((): void => read(true), [read]);

  return { ...progress, sync };
}

/** Compatibility wrapper for consumers that still own a `<video>` element. */
export function useVideoProgress(
  videoRef: RefObject<HTMLVideoElement | null>,
  active: boolean,
): VideoProgress & { sync: () => void } {
  const clock = useMemo(() => createVideoClock(videoRef), [videoRef]);
  return usePlaybackProgress(clock, active);
}
