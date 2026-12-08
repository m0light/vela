import { describe, expect, it } from 'vitest';
import { countLabel, formatRuntime, formatVote, offerTypeLabel } from './format';

describe('formatRuntime', () => {
  it('formats hours and minutes', () => {
    expect(formatRuntime(139)).toBe('2h 19m');
    expect(formatRuntime(120)).toBe('2h');
    expect(formatRuntime(45)).toBe('45m');
  });

  it('returns null for missing or invalid values', () => {
    expect(formatRuntime(null)).toBeNull();
    expect(formatRuntime(0)).toBeNull();
    expect(formatRuntime(Number.NaN)).toBeNull();
  });
});

describe('formatVote', () => {
  it('formats a score out of ten', () => {
    expect(formatVote(8.4)).toBe('8.4/10');
    expect(formatVote(0)).toBeNull();
    expect(formatVote(null)).toBeNull();
  });
});

describe('countLabel', () => {
  it('pluralises on anything but one', () => {
    expect(countLabel(1, 'season')).toBe('1 season');
    expect(countLabel(8, 'season')).toBe('8 seasons');
    expect(countLabel(0, 'episode')).toBe('0 episodes');
  });
});

describe('offerTypeLabel', () => {
  it('labels every offer type', () => {
    expect(offerTypeLabel('free')).toBe('Free');
    expect(offerTypeLabel('flatrate')).toBe('Stream');
    expect(offerTypeLabel('buy')).toBe('Buy');
  });
});
