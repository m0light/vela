import { describe, expect, it } from 'vitest';
import { SUBTITLE_MAX_OFFSET_MS, clampSubtitleOffsetMs } from './offset';

describe('clampSubtitleOffsetMs', () => {
  it('keeps values inside the one minute window', () => {
    expect(clampSubtitleOffsetMs(250)).toBe(250);
    expect(clampSubtitleOffsetMs(-250)).toBe(-250);
    expect(clampSubtitleOffsetMs(99_999)).toBe(SUBTITLE_MAX_OFFSET_MS);
    expect(clampSubtitleOffsetMs(-99_999)).toBe(-SUBTITLE_MAX_OFFSET_MS);
  });

  it('rounds to whole milliseconds and treats non-finite input as zero', () => {
    expect(clampSubtitleOffsetMs(99.6)).toBe(100);
    expect(clampSubtitleOffsetMs(Number.NaN)).toBe(0);
    expect(clampSubtitleOffsetMs(Number.POSITIVE_INFINITY)).toBe(0);
  });
});
