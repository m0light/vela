/** Subtitle timing can be shifted up to one minute in either direction. */
export const SUBTITLE_MAX_OFFSET_MS = 60_000;

/** One press of the offset controls; matches the stepper buttons in the menu. */
export const SUBTITLE_OFFSET_STEP_MS = 100;

/** Shift-held step and the ±0.5 s nudge buttons in the subtitle menu. */
export const SUBTITLE_OFFSET_LARGE_STEP_MS = 500;

/** Keeps an offset inside the supported window and on whole milliseconds. */
export function clampSubtitleOffsetMs(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(Math.min(SUBTITLE_MAX_OFFSET_MS, Math.max(-SUBTITLE_MAX_OFFSET_MS, value)));
}
