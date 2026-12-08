import { SUBTITLE_CUE_GAP_GRACE_SECONDS } from '@/lib/subtitles/parse';

/**
 * A shell-owned engine emits cues as a set at one presentation time, not as
 * timestamped ranges. The hook closes the previous interval when the next cue
 * event arrives, which turns the stream back into ranges the overlay can shift
 * with the subtitle offset.
 */
export interface NativeCueInterval {
  start: number;
  /** `Infinity` until the engine reports the cue cleared. */
  end: number;
  text: string;
}

/** Push-style view of the native cue intervals. */
export interface NativeCueTimeline {
  read: () => readonly NativeCueInterval[];
  subscribe: (listener: () => void) => () => void;
}

/** All cue text active at `timeSeconds`, joining simultaneous lines. */
export function activeNativeCueText(
  intervals: readonly NativeCueInterval[],
  timeSeconds: number,
): string {
  if (!Number.isFinite(timeSeconds)) return '';

  const parts: string[] = [];
  let lastEndedText = '';
  let lastEndedAt = Number.NEGATIVE_INFINITY;

  for (const interval of intervals) {
    // Intervals are appended in presentation order.
    if (interval.start > timeSeconds) break;

    if (timeSeconds < interval.end) {
      const text = interval.text.trim();
      if (text) parts.push(text);
    } else if (interval.end > lastEndedAt) {
      lastEndedText = interval.text;
      lastEndedAt = interval.end;
    }
  }

  if (parts.length > 0) return parts.join('\n');
  // The engine clears cues a fraction before the next one starts; keep the
  // line through that gap so subtitles do not flicker.
  if (lastEndedText && timeSeconds - lastEndedAt <= SUBTITLE_CUE_GAP_GRACE_SECONDS) {
    return lastEndedText.trim();
  }
  return '';
}
