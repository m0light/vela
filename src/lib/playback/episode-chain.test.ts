import { describe, expect, it } from 'vitest';
import { findEpisodeNeighbors } from './episode-chain';

const episodes = [
  { key: 'tv:1:1:1', label: 'E1' },
  { key: 'tv:1:1:2', label: 'E2' },
  { key: 'tv:1:1:3', label: 'E3' },
];

describe('findEpisodeNeighbors', () => {
  it('returns both neighbours in the middle of a season', () => {
    const result = findEpisodeNeighbors(episodes, 'tv:1:1:2');
    expect(result.index).toBe(1);
    expect(result.previous?.label).toBe('E1');
    expect(result.next?.label).toBe('E3');
  });

  it('does not wrap around at either boundary', () => {
    const first = findEpisodeNeighbors(episodes, 'tv:1:1:1');
    expect(first.previous).toBeNull();
    expect(first.next?.label).toBe('E2');

    const last = findEpisodeNeighbors(episodes, 'tv:1:1:3');
    expect(last.previous?.label).toBe('E2');
    expect(last.next).toBeNull();
  });

  it('returns no navigation when the key is unknown', () => {
    expect(findEpisodeNeighbors(episodes, 'tv:1:2:1')).toEqual({
      index: -1,
      previous: null,
      next: null,
    });
  });
});
