import { useCallback, useEffect, useRef, useState } from 'react';
import { formatPlaybackTime } from '@/lib/playback/time';
import { strings } from '@/lib/strings';
import { usePlaybackProgress, type BufferedRange, type PlaybackClock } from './use-video-progress';

/**
 * The seek bar and elapsed clock. These are the only parts of the player that
 * change several times a second, so they are isolated from `NativePlayer` and
 * re-render without touching the rest of the chrome.
 */

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function percentOf(value: number, duration: number): number {
  return duration > 0 ? clamp((value / duration) * 100, 0, 100) : 0;
}

function BufferedBars({ ranges }: { ranges: readonly BufferedRange[] }): React.JSX.Element {
  return (
    <>
      {ranges.map((range, index) => (
        <span
          key={index}
          className="absolute inset-y-0 bg-media-ink/30"
          style={{
            left: `${range.start * 100}%`,
            width: `${Math.max(0, range.end - range.start) * 100}%`,
          }}
        />
      ))}
    </>
  );
}

export function PlaybackClock({
  clock,
  active,
  className,
}: {
  clock: PlaybackClock;
  active: boolean;
  className?: string | undefined;
}): React.JSX.Element {
  const { current, duration } = usePlaybackProgress(clock, active);

  return (
    <span className={className}>
      {formatPlaybackTime(current)} / {formatPlaybackTime(duration)}
    </span>
  );
}

export function SeekBar({
  clock,
  active,
  loopA,
  loopB,
  onSeek,
  variant = 'default',
}: {
  clock: PlaybackClock;
  active: boolean;
  loopA: number | null;
  loopB: number | null;
  /** Called once when a drag ends (or immediately for keyboard seeks). */
  onSeek: (target: number) => void;
  /** Desktop gives the bar a taller hit area and a hover-revealed thumb. */
  variant?: 'default' | 'desktop' | undefined;
}): React.JSX.Element {
  const { current, duration, buffered } = usePlaybackProgress(clock, active);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [scrub, setScrub] = useState<number | null>(null);
  const [pendingSeek, setPendingSeek] = useState<{ target: number; from: number } | null>(null);
  const scrubRef = useRef<number | null>(null);
  const hoverFrameRef = useRef<number | null>(null);
  const pendingHoverRef = useRef<number | null>(null);

  // Keep the thumb on the committed seek target until the media element
  // reports a new position. Without this, a keyboard seek snaps back to the
  // old time for a frame. The first reported change wins, so a stream that
  // lands on a different keyframe still shows the truth.
  useEffect(() => {
    if (pendingSeek && current !== pendingSeek.from) setPendingSeek(null);
  }, [current, pendingSeek]);

  const cancelHoverFrame = useCallback((): void => {
    if (hoverFrameRef.current !== null) {
      window.cancelAnimationFrame(hoverFrameRef.current);
      hoverFrameRef.current = null;
    }
    pendingHoverRef.current = null;
  }, []);

  useEffect(() => cancelHoverFrame, [cancelHoverFrame]);

  const displayed = scrub ?? pendingSeek?.target ?? current;
  const progress = percentOf(displayed, duration);

  const requestSeek = (target: number): void => {
    setPendingSeek({ target, from: current });
    onSeek(target);
  };

  const beginScrub = (event: React.PointerEvent<HTMLInputElement>): void => {
    if (duration <= 0) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    // The range also receives a click from the keyboard/native controls; only
    // treat a pointer press as the start of a drag.
    scrubRef.current = current;
    setScrub(current);
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Older WebViews may not implement pointer capture; the change handler
      // still commits on release through the input's own change event.
    }
  };

  const previewScrub = (value: number): void => {
    if (scrubRef.current === null) {
      // Keyboard/assistive changes are discrete seeks, not drags.
      requestSeek(value);
      return;
    }
    scrubRef.current = value;
    setScrub(value);
  };

  const commitScrub = (): void => {
    const target = scrubRef.current;
    if (target === null) return;
    scrubRef.current = null;
    setScrub(null);
    requestSeek(target);
  };

  const updateHover = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (duration <= 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    pendingHoverRef.current = clamp((event.clientX - rect.left) / rect.width, 0, 1) * duration;
    if (hoverFrameRef.current !== null) return;
    hoverFrameRef.current = window.requestAnimationFrame(() => {
      hoverFrameRef.current = null;
      setHoverTime(pendingHoverRef.current);
    });
  };

  const clearHover = (): void => {
    cancelHoverFrame();
    setHoverTime(null);
  };

  return (
    <div
      data-testid="seek-bar"
      className={`group/seek relative flex items-center ${variant === 'desktop' ? 'h-6' : 'h-4'}`}
      onPointerMove={updateHover}
      onPointerLeave={clearHover}
    >
      <input
        type="range"
        min={0}
        max={duration > 0 ? duration : 0}
        step={0.1}
        value={Math.min(displayed, duration || 0)}
        aria-label={strings.title.seek}
        aria-valuetext={`${formatPlaybackTime(displayed)} / ${formatPlaybackTime(duration)}`}
        onPointerDown={beginScrub}
        onChange={(event) => previewScrub(Number(event.target.value))}
        onPointerUp={commitScrub}
        onPointerCancel={commitScrub}
        className="peer absolute inset-0 z-player-chrome h-full w-full cursor-pointer appearance-none bg-transparent opacity-0"
      />

      <div
        aria-hidden="true"
        className={`absolute inset-x-0 top-1/2 -translate-y-1/2 overflow-hidden rounded-full bg-media-ink/20 peer-focus-visible:ring-2 peer-focus-visible:ring-media-ink ${
          variant === 'desktop' ? 'h-1.5' : 'h-1'
        }`}
      >
        <BufferedBars ranges={buffered} />
        <span
          className="absolute inset-y-0 left-0 bg-[var(--accent)]"
          style={{ width: `${progress}%` }}
        />
        {loopA !== null && duration > 0 ? (
          <span
            className="absolute inset-y-0 w-0.5 bg-media-ink"
            style={{ left: `${percentOf(loopA, duration)}%` }}
          />
        ) : null}
        {loopB !== null && duration > 0 ? (
          <span
            className="absolute inset-y-0 w-0.5 bg-media-ink/70"
            style={{ left: `${percentOf(loopB, duration)}%` }}
          />
        ) : null}
      </div>

      <span
        aria-hidden="true"
        data-testid="seek-thumb"
        className={`pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--accent)] shadow ${
          variant === 'desktop'
            ? 'size-3.5 opacity-0 transition-opacity duration-150 group-hover/seek:opacity-100 group-focus-within/seek:opacity-100'
            : 'size-3'
        }`}
        style={{ left: `${progress}%` }}
      />

      {hoverTime !== null && duration > 0 ? (
        <span
          className="pointer-events-none absolute bottom-4 -translate-x-1/2 rounded bg-media-scrim-strong px-1.5 py-0.5 text-micro tabular-nums text-media-ink"
          style={{ left: `${percentOf(hoverTime, duration)}%` }}
        >
          {formatPlaybackTime(hoverTime)}
        </span>
      ) : null}
    </div>
  );
}
