import { useEffect, useState } from 'react';
import { useSettings } from '@/lib/settings/use-settings';
import type { PlaybackClock } from '@/lib/playback/clock';
import { activeNativeCueText, type NativeCueTimeline } from '@/lib/playback/native-cues';
import {
  subtitleBackgroundStyle,
  subtitleFontStack,
  subtitlePositionCss,
  subtitleSizeCss,
  type SubtitleCue,
} from '@/lib/subtitles';
import { activeCueText } from '@/lib/subtitles';
import { activeTextTrackCueText } from './embedded';
import type { SubtitleTrack } from './types';

const scheduleFrame =
  typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function'
    ? (callback: FrameRequestCallback): number => window.requestAnimationFrame(callback)
    : (callback: FrameRequestCallback): number =>
        window.setTimeout(() => callback(performance.now()), 33);

const cancelFrame =
  typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function'
    ? (handle: number): void => window.cancelAnimationFrame(handle)
    : (handle: number): void => window.clearTimeout(handle);

const CUE_SCAN_INTERVAL_MS = 80;

/** Reads the current cue text without re-rendering on every video frame. */
function useActiveCueText(
  clock: PlaybackClock,
  track: SubtitleTrack | null,
  cues: SubtitleCue[] | null,
  offsetMs: number,
  visible: boolean,
  nativeCues: NativeCueTimeline | null,
): string {
  const [text, setText] = useState('');

  useEffect(() => {
    if (!visible || !track) {
      setText('');
      return;
    }

    let frame = 0;
    let running = false;
    let last = '';
    let lastScan = -CUE_SCAN_INTERVAL_MS;
    let active = true;

    const scan = (): void => {
      const time = clock.read().current - offsetMs / 1000;
      const next =
        track.source === 'embedded'
          ? activeTextTrackCueText(track.textTrack, time)
          : track.source === 'native'
            ? activeNativeCueText(nativeCues?.read() ?? [], time)
            : activeCueText(cues ?? [], time);
      if (next !== last) {
        last = next;
        setText(next);
      }
    };

    const loop = (now: number): void => {
      if (!active || !running) return;
      // A paused or buffering player has no cue changes; event handlers scan
      // once instead of waking the main thread every frame.
      if (clock.isPaused()) {
        running = false;
        return;
      }
      if (now - lastScan >= CUE_SCAN_INTERVAL_MS) {
        lastScan = now;
        scan();
      }
      frame = scheduleFrame(loop);
    };

    const startLoop = (): void => {
      if (running || !active) return;
      running = true;
      lastScan = -CUE_SCAN_INTERVAL_MS;
      frame = scheduleFrame(loop);
    };

    const stopLoop = (): void => {
      running = false;
      if (frame !== 0) {
        cancelFrame(frame);
        frame = 0;
      }
    };

    const unsubscribe = clock.subscribe(() => {
      if (clock.isPaused()) {
        stopLoop();
        scan();
      } else {
        startLoop();
      }
    });

    // Native cues arrive as events rather than through a DOM TextTrack. A
    // paused player has no clock tick, so the cue itself has to wake the scan.
    const unsubscribeCues =
      track.source === 'native' && nativeCues ? nativeCues.subscribe(() => scan()) : null;

    if (clock.isPaused()) scan();
    else startLoop();

    return () => {
      active = false;
      stopLoop();
      unsubscribe();
      unsubscribeCues?.();
    };
  }, [clock, cues, nativeCues, offsetMs, track, visible]);

  return text;
}

export function SubtitleOverlay({
  clock,
  track,
  cues,
  offsetMs,
  visible,
  liftPx = 0,
  nativeCues = null,
}: {
  clock: PlaybackClock;
  track: SubtitleTrack | null;
  cues: SubtitleCue[] | null;
  offsetMs: number;
  visible: boolean;
  /** Extra distance from the bottom while player chrome covers the video. */
  liftPx?: number | undefined;
  /** Embedded cue source when the shell's engine owns the stream. */
  nativeCues?: NativeCueTimeline | null | undefined;
}): React.JSX.Element | null {
  const { settings } = useSettings();
  const text = useActiveCueText(clock, track, cues, offsetMs, visible, nativeCues);

  if (!visible || !track || !text) return null;

  const direction = /^(ar|fa|he|ur|ps|ckb)(-|$)/i.test(track.language) ? 'rtl' : 'auto';
  const position = subtitlePositionCss(settings.subtitlePosition);

  return (
    <div
      className="pointer-events-none absolute inset-x-0 z-raised flex justify-center px-4"
      style={{
        bottom: liftPx > 0 ? `calc(${position} + ${liftPx}px)` : position,
        transition: 'bottom var(--dur-base) var(--ease-out)',
      }}
    >
      <span
        dir={direction}
        lang={track.language || undefined}
        className="block max-w-[min(92vw,1100px)] whitespace-pre-line text-center"
        style={{
          color: settings.subtitleColor,
          fontFamily: subtitleFontStack(settings.subtitleFontFamily),
          fontSize: subtitleSizeCss(settings.subtitleSize),
          lineHeight: 1.35,
          fontWeight: 500,
          unicodeBidi: 'plaintext',
          ...subtitleBackgroundStyle(settings.subtitleBackground),
        }}
      >
        {text}
      </span>
    </div>
  );
}
