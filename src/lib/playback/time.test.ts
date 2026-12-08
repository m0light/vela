import { describe, expect, it } from 'vitest';
import { formatPlaybackTime } from './time';

describe('formatPlaybackTime', () => {
  it('formats minutes and seconds', () => {
    expect(formatPlaybackTime(0)).toBe('0:00');
    expect(formatPlaybackTime(5)).toBe('0:05');
    expect(formatPlaybackTime(65)).toBe('1:05');
    expect(formatPlaybackTime(3599)).toBe('59:59');
  });

  it('adds hours once the runtime crosses an hour', () => {
    expect(formatPlaybackTime(3600)).toBe('1:00:00');
    expect(formatPlaybackTime(8348)).toBe('2:19:08');
  });

  it('handles unknown durations', () => {
    expect(formatPlaybackTime(Number.NaN)).toBe('0:00');
    expect(formatPlaybackTime(-4)).toBe('0:00');
    expect(formatPlaybackTime(Number.POSITIVE_INFINITY)).toBe('0:00');
  });
});
