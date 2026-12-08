import { describe, expect, it } from 'vitest';
import { formatSubtitleOffset } from './offset-format';

describe('formatSubtitleOffset', () => {
  it('signs positive and negative offsets and keeps one decimal', () => {
    expect(formatSubtitleOffset(0)).toBe('0.0 s');
    expect(formatSubtitleOffset(100)).toBe('+0.1 s');
    expect(formatSubtitleOffset(1_250)).toBe('+1.3 s');
    expect(formatSubtitleOffset(-1_000)).toBe('−1.0 s');
  });

  it('treats sub-frame values as zero instead of signed zero', () => {
    expect(formatSubtitleOffset(10)).toBe('0.0 s');
    expect(formatSubtitleOffset(-10)).toBe('0.0 s');
  });
});
