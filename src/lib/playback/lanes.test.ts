import { describe, expect, it } from 'vitest';
import { buildLaneCandidates } from './lanes';
import { NATIVE_PROVIDERS } from './providers';

const LANE_COUNT = Object.values(NATIVE_PROVIDERS).reduce(
  (total, provider) => total + Math.max(1, provider.servers.length),
  0,
);

describe('buildLaneCandidates', () => {
  it('flattens every provider lane into one unique candidate', () => {
    const candidates = buildLaneCandidates({ audio: 'original' });

    expect(candidates).toHaveLength(LANE_COUNT);
    expect(new Set(candidates.map((entry) => entry.key)).size).toBe(LANE_COUNT);
    expect(candidates.map((entry) => entry.key)).toContain('vidy.st:miami');
    expect(candidates.map((entry) => entry.key)).toContain('megaplay.buzz:sub');
  });

  it('adds an auto lane for a provider without selectable servers', () => {
    const candidates = buildLaneCandidates({ audio: 'original' });

    expect(candidates).toContainEqual(
      expect.objectContaining({ key: 'vidspark.to:auto', lane: 'auto' }),
    );
  });

  it('carries the declared 4K flag and audio without renaming the lane', () => {
    const miami = buildLaneCandidates({ audio: 'original' }).find(
      (entry) => entry.key === 'vidy.st:miami',
    );

    expect(miami?.has4k).toBe(true);
    expect(miami?.audio).toBe('original');
    expect(miami?.label).toBe('Miami');
  });

  it('keeps the requested anime track and drops the other', () => {
    const candidates = buildLaneCandidates({ audio: 'original', track: 'sub' });

    expect(candidates.some((entry) => entry.lane === 'sub')).toBe(true);
    expect(candidates.some((entry) => entry.lane === 'dub')).toBe(false);
    expect(candidates).toHaveLength(LANE_COUNT - 2);
  });

  it('keeps every track when no track is preferred', () => {
    const candidates = buildLaneCandidates({ audio: 'original' });

    expect(candidates.some((entry) => entry.lane === 'sub')).toBe(true);
    expect(candidates.some((entry) => entry.lane === 'dub')).toBe(true);
  });

  it('marks anime-first providers as the kind preference', () => {
    const candidates = buildLaneCandidates({ audio: 'original' });
    const anime = candidates.find((entry) => entry.key === 'settlar.io:sub');
    const general = candidates.find((entry) => entry.key === 'vidy.st:miami');

    expect(anime?.preferredFor).toEqual(['anime']);
    expect(general?.preferredFor).toBeUndefined();
  });
});
