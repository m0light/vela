import { describe, expect, it } from 'vitest';
import {
  emptyAnimeState,
  readAnimeState,
  thisSeasonState,
  toAnimeFilters,
  writeAnimeState,
} from './anime-filters';

describe('anime URL state', () => {
  it('round-trips every filter', () => {
    const state = {
      sort: 'TRENDING_DESC' as const,
      format: 'TV' as const,
      status: 'RELEASING' as const,
      season: 'FALL' as const,
      year: 2026,
      q: 'frieren',
    };
    expect(readAnimeState(writeAnimeState(state))).toEqual(state);
    expect(toAnimeFilters(state)).toEqual({
      sort: 'TRENDING_DESC',
      format: 'TV',
      status: 'RELEASING',
      season: 'FALL',
      year: 2026,
      search: 'frieren',
    });
  });

  it('ignores unknown values and defaults the sort', () => {
    expect(readAnimeState(new URLSearchParams('sort=nope&format=BAD&year=12'))).toEqual({
      sort: 'POPULARITY_DESC',
    });
    expect(emptyAnimeState()).toEqual({ sort: 'POPULARITY_DESC' });
  });

  it('builds the current season preset', () => {
    expect(thisSeasonState(new Date('2026-04-10T00:00:00Z'))).toEqual({
      sort: 'TRENDING_DESC',
      season: 'SPRING',
      year: 2026,
    });
  });
});
