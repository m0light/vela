import { describe, expect, it } from 'vitest';
import { closestLevel, highestLevel, qualityHeightFromSetting } from './player-preferences';

describe('qualityHeightFromSetting', () => {
  it('extracts a height from a quality label', () => {
    expect(qualityHeightFromSetting('1080p')).toBe(1080);
    expect(qualityHeightFromSetting('720p')).toBe(720);
  });

  it('returns null for auto and unknown labels', () => {
    expect(qualityHeightFromSetting('auto')).toBeNull();
    expect(qualityHeightFromSetting('2160')).toBeNull();
    expect(qualityHeightFromSetting('')).toBeNull();
  });
});

describe('closestLevel', () => {
  const levels = [
    { index: 0, height: 1080 },
    { index: 1, height: 720 },
    { index: 2, height: 480 },
    { index: 3, height: null },
  ];

  it('prefers an exact height match', () => {
    expect(closestLevel(levels, 720)).toBe(1);
  });

  it('falls back to the highest level at or below the preference', () => {
    expect(closestLevel(levels, 900)).toBe(1);
    expect(closestLevel(levels, 800)).toBe(1);
  });

  it('uses the smallest level when every level is above the preference', () => {
    expect(closestLevel(levels, 360)).toBe(2);
  });

  it('ignores levels without a height and handles an empty list', () => {
    expect(closestLevel([{ index: 0, height: null }], 1080)).toBeNull();
    expect(closestLevel([], 1080)).toBeNull();
  });
});

describe('highestLevel', () => {
  it('picks the highest height regardless of list order', () => {
    expect(
      highestLevel([
        { index: 0, height: 720 },
        { index: 1, height: 2160 },
        { index: 2, height: 1080 },
      ]),
    ).toBe(1);
  });

  it('breaks a height tie on bitrate', () => {
    expect(
      highestLevel([
        { index: 0, height: 1080, bitrate: 4_000_000 },
        { index: 1, height: 1080, bitrate: 8_000_000 },
      ]),
    ).toBe(1);
  });

  it('ignores levels without a height and handles an empty list', () => {
    expect(highestLevel([{ index: 0, height: null, bitrate: 99_000_000 }])).toBeNull();
    expect(highestLevel([])).toBeNull();
  });
});
