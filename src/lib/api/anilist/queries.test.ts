import { describe, expect, it } from 'vitest';
import { ANIME_PAGE_QUERY, animePageVariables } from './queries';

describe('anime page query', () => {
  it('maps filters to AniList variables and omits absent filters', () => {
    expect(
      animePageVariables({
        page: 2,
        perPage: 30,
        sort: 'TRENDING_DESC',
        format: 'TV',
        year: 2026,
        search: 'frieren',
      }),
    ).toEqual({
      page: 2,
      perPage: 30,
      sort: ['TRENDING_DESC'],
      format: ['TV'],
      seasonYear: 2026,
      search: 'frieren',
    });
  });

  it('never requests adult entries', () => {
    expect(ANIME_PAGE_QUERY).toContain('isAdult: false');
    expect(ANIME_PAGE_QUERY).toContain('type: ANIME');
    expect(
      animePageVariables({ page: 1, perPage: 30, sort: 'POPULARITY_DESC' }),
    ).not.toHaveProperty('format');
  });
});
