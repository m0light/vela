import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { server } from '@/test/msw';
import {
  getCollection,
  getDiscoverPage,
  getRelatedTitles,
  getWatchProviders,
  searchTitlesPage,
} from './endpoints';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('searchTitlesPage', () => {
  it('includes adult animation but hides live-action adult and softcore results', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');

    let includeAdult: string | null = null;
    server.use(
      http.get('https://api.themoviedb.org/3/search/multi', ({ request }) => {
        includeAdult = new URL(request.url).searchParams.get('include_adult');
        return HttpResponse.json({
          page: 1,
          total_pages: 1,
          results: [
            { id: 1, media_type: 'movie', title: 'Live Action', adult: true, genre_ids: [] },
            { id: 2, media_type: 'tv', name: 'Overflow', adult: true, genre_ids: [16] },
            {
              id: 3,
              media_type: 'movie',
              title: 'Softcore',
              adult: false,
              softcore: true,
              genre_ids: [],
            },
            { id: 4, media_type: 'movie', title: 'Normal', adult: false, genre_ids: [18] },
          ],
        });
      }),
    );

    const page = await searchTitlesPage('overflow', { language: 'en-US', country: 'US' }, 1, {
      includeAdult: true,
    });

    expect(includeAdult).toBe('true');
    expect(page.items.map((item) => item.id)).toEqual([2, 4]);
  });
});

describe('getDiscoverPage', () => {
  const locale = { language: 'en-US', country: 'US' };

  it('maps the refine facets onto discover parameters', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    let requested = '';
    server.use(
      http.get('https://api.themoviedb.org/3/discover/tv', ({ request }) => {
        requested = request.url;
        return HttpResponse.json({
          page: 2,
          total_pages: 5,
          total_results: 123,
          results: [{ id: 1, name: 'Filtered show', genre_ids: [18] }],
        });
      }),
    );

    const result = await getDiscoverPage('tv', locale, 2, {
      genres: [18, 80],
      genreMatch: 'all',
      excludeGenres: [16],
      yearFrom: 1990,
      yearTo: 1999,
      rating: 8,
      minVotes: 5000,
      runtimeMax: 60,
      language: 'ja',
      country: 'JP',
      providers: [8, 9],
      status: 0,
      seriesType: 4,
      network: 213,
      sort: 'vote_average.desc',
    });

    const params = new URL(requested).searchParams;
    expect(params.get('with_genres')).toBe('18,80');
    expect(params.get('without_genres')).toBe('16');
    expect(params.get('first_air_date.gte')).toBe('1990-01-01');
    expect(params.get('first_air_date.lte')).toBe('1999-12-31');
    expect(params.get('vote_average.gte')).toBe('8');
    expect(params.get('vote_count.gte')).toBe('5000');
    expect(params.get('with_runtime.lte')).toBe('60');
    expect(params.get('with_original_language')).toBe('ja');
    expect(params.get('with_origin_country')).toBe('JP');
    expect(params.get('with_watch_providers')).toBe('8|9');
    expect(params.get('with_status')).toBe('0');
    expect(params.get('with_type')).toBe('4');
    expect(params.get('with_networks')).toBe('213');
    expect(params.get('sort_by')).toBe('vote_average.desc');
    expect(result.totalResults).toBe(123);
    expect(result.items[0]?.title).toBe('Filtered show');
  });
});

describe('getCollection', () => {
  const locale = { language: 'en-US', country: 'US' };

  it('maps every franchise part in release order', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    server.use(
      http.get('https://api.themoviedb.org/3/collection/10', () =>
        HttpResponse.json({
          id: 10,
          name: 'Star Wars Collection',
          overview: 'A galaxy far, far away.',
          poster_path: null,
          backdrop_path: null,
          parts: [
            {
              id: 11,
              title: 'A New Hope',
              release_date: '1977-05-25',
              poster_path: null,
              genre_ids: [12],
            },
            {
              id: 12,
              title: 'The Empire Strikes Back',
              release_date: '1980-05-21',
              poster_path: null,
              genre_ids: [12],
            },
          ],
        }),
      ),
    );

    const collection = await getCollection(10, locale);
    expect(collection?.name).toBe('Star Wars Collection');
    expect(collection?.overview).toBe('A galaxy far, far away.');
    expect(collection?.items.map((item) => item.title)).toEqual([
      'A New Hope',
      'The Empire Strikes Back',
    ]);
  });
});

describe('getWatchProviders', () => {
  const locale = { language: 'en-US', country: 'US' };

  it('dedupes and sorts the region-scoped services', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    let region: string | null = null;
    server.use(
      http.get('https://api.themoviedb.org/3/watch/providers/movie', ({ request }) => {
        region = new URL(request.url).searchParams.get('watch_region');
        return HttpResponse.json({
          results: [
            { provider_id: 9, provider_name: 'Prime Video' },
            { provider_id: 8, provider_name: 'Netflix' },
            { provider_id: 8, provider_name: 'Netflix' },
          ],
        });
      }),
    );

    expect(await getWatchProviders('movie', locale)).toEqual([
      { id: 8, name: 'Netflix' },
      { id: 9, name: 'Prime Video' },
    ]);
    expect(region).toBe('US');
  });
});

describe('getRelatedTitles', () => {
  const locale = { language: 'en-US', country: 'US' };

  it('keeps adult animation, hides live-action adult/softcore, dedupes and excludes the source', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');

    const adultFlags: (string | null)[] = [];
    server.use(
      http.get('https://api.themoviedb.org/3/tv/95897/recommendations', ({ request }) => {
        const url = new URL(request.url);
        adultFlags.push(url.searchParams.get('include_adult'));
        const page = url.searchParams.get('page');
        return HttpResponse.json({
          page: Number(page),
          total_pages: 2,
          results:
            page === '3'
              ? []
              : page === '2'
                ? [
                    { id: 103, media_type: 'tv', name: 'Anime C', genre_ids: [16] },
                    { id: 101, media_type: 'tv', name: 'Anime A', genre_ids: [16] },
                    {
                      id: 998,
                      media_type: 'movie',
                      title: 'Softcore',
                      softcore: true,
                      genre_ids: [],
                    },
                  ]
                : [
                    { id: 95897, media_type: 'tv', name: 'Overflow', adult: true, genre_ids: [16] },
                    {
                      id: 101,
                      media_type: 'tv',
                      name: 'Anime A',
                      adult: true,
                      genre_ids: [16],
                      original_language: 'ja',
                    },
                    { id: 102, media_type: 'tv', name: 'Anime B', genre_ids: [16] },
                    {
                      id: 999,
                      media_type: 'movie',
                      title: 'Live Action',
                      adult: true,
                      genre_ids: [],
                    },
                  ],
        });
      }),
      http.get('https://api.themoviedb.org/3/tv/95897/similar', ({ request }) => {
        adultFlags.push(new URL(request.url).searchParams.get('include_adult'));
        return HttpResponse.json({
          page: 1,
          total_pages: 1,
          results: [
            {
              id: 104,
              media_type: 'tv',
              name: 'Anime D',
              genre_ids: [16],
              original_language: 'ja',
              vote_count: 100,
              popularity: 20,
            },
          ],
        });
      }),
    );

    const related = await getRelatedTitles('tv', 95897, locale, {
      includeAdult: true,
      seedGenres: [16],
      seedLanguage: 'ja',
    });

    expect(adultFlags.length).toBeGreaterThan(0);
    expect(adultFlags.every((value) => value === 'true')).toBe(true);
    expect(related.recommendations.map((item) => item.id)).toEqual([101, 102, 103, 104]);
    expect(related.similar).toEqual([]);
  });

  it('fills Similar titles from the ranked similar pool when recommendations fill a page', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');

    const anime = (id: number) => ({
      id,
      media_type: 'tv',
      name: `Anime ${id}`,
      genre_ids: [16],
      original_language: 'ja',
      vote_count: 100,
      popularity: 1,
    });

    server.use(
      http.get('https://api.themoviedb.org/3/tv/1/recommendations', ({ request }) => {
        const page = new URL(request.url).searchParams.get('page');
        const ids =
          page === '3'
            ? []
            : page === '2'
              ? Array.from({ length: 10 }, (_, index) => 1010 + index)
              : Array.from({ length: 10 }, (_, index) => 1000 + index);
        return HttpResponse.json({
          page: Number(page),
          total_pages: 2,
          results: ids.map(anime),
        });
      }),
      http.get('https://api.themoviedb.org/3/tv/1/similar', () =>
        HttpResponse.json({
          page: 1,
          total_pages: 1,
          results: [
            {
              id: 2000,
              media_type: 'tv',
              name: 'Best match',
              genre_ids: [16],
              original_language: 'ja',
              vote_count: 100,
              popularity: 20,
            },
            {
              id: 2001,
              media_type: 'tv',
              name: 'Ok match',
              genre_ids: [16],
              original_language: 'en',
              vote_count: 1000,
              popularity: 50,
            },
            {
              id: 2002,
              media_type: 'tv',
              name: 'Weak match',
              genre_ids: [35],
              original_language: 'ja',
              vote_count: 5000,
              popularity: 100,
            },
          ],
        }),
      ),
    );

    const related = await getRelatedTitles('tv', 1, locale, {
      seedGenres: [16],
      seedLanguage: 'ja',
    });

    expect(related.recommendations).toHaveLength(20);
    expect(related.similar.map((item) => item.id)).toEqual([2000, 2001, 2002]);
  });

  it('ranks deeper recommendation pages for Similar titles', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');

    const pageItem = (id: number, genre: number, language: string, votes: number) => ({
      id,
      media_type: 'tv',
      name: `Show ${id}`,
      genre_ids: [genre],
      original_language: language,
      vote_count: votes,
      popularity: votes / 10,
    });

    server.use(
      http.get('https://api.themoviedb.org/3/tv/2/recommendations', ({ request }) => {
        const page = new URL(request.url).searchParams.get('page');
        const results =
          page === '3'
            ? Array.from({ length: 20 }, (_, index) => pageItem(3000 + index, 16, 'ja', 1000))
            : page === '2'
              ? Array.from({ length: 20 }, (_, index) => pageItem(2000 + index, 35, 'en', 10))
              : Array.from({ length: 20 }, (_, index) => pageItem(1000 + index, 16, 'ja', 100));
        return HttpResponse.json({ page: Number(page), total_pages: 3, results });
      }),
    );

    const related = await getRelatedTitles('tv', 2, locale, {
      seedGenres: [16],
      seedLanguage: 'ja',
    });

    expect(related.recommendations.map((item) => item.id)).toEqual(
      Array.from({ length: 20 }, (_, index) => 1000 + index),
    );
    expect(related.similar.slice(0, 3).map((item) => item.id)).toEqual([3000, 3001, 3002]);
  });
});
