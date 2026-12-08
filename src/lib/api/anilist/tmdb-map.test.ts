import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { configureMetadataCache } from '@/lib/api/tmdb/cache';
import { MemoryRepository } from '@/lib/db/memory';
import { server } from '@/test/msw';
import { frierenRaw, untitledRaw } from '@/test/fixtures/anilist';
import { mapAnime } from './mappers';
import { getBundledAnimeMatch, resolveAnimeMatch } from './tmdb-map';

afterEach(() => {
  vi.unstubAllEnvs();
  configureMetadataCache(null);
});

describe('anime to TMDB mapping', () => {
  it('reads the bundled map', async () => {
    await expect(getBundledAnimeMatch(154587)).resolves.toEqual({
      mediaType: 'tv',
      tmdbId: 209867,
    });
    await expect(getBundledAnimeMatch(999999999)).resolves.toBeNull();
  });

  it('falls back to a filtered TMDB search and caches the match', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    const repo = new MemoryRepository();
    configureMetadataCache(repo.metadataCache);
    let calls = 0;
    server.use(
      http.get('https://api.themoviedb.org/3/search/tv', () => {
        calls += 1;
        return HttpResponse.json({
          page: 1,
          total_pages: 1,
          total_results: 2,
          results: [
            {
              id: 1,
              name: 'Live action impostor',
              original_name: 'Frieren',
              first_air_date: '2023-09-29',
              original_language: 'en',
              genre_ids: [18],
            },
            {
              id: 22,
              name: 'Sousou no Frieren',
              original_name: 'Sousou no Frieren',
              first_air_date: '2023-09-29',
              original_language: 'ja',
              genre_ids: [16, 12],
            },
          ],
        });
      }),
      http.get('https://api.themoviedb.org/3/search/movie', () =>
        HttpResponse.json({ page: 1, total_pages: 1, total_results: 0, results: [] }),
      ),
    );

    const anime = mapAnime({
      ...untitledRaw,
      id: 999999999,
      title: { romaji: 'Sousou no Frieren', english: 'Frieren', native: null },
    });
    await expect(resolveAnimeMatch(anime, { allowSearch: true })).resolves.toEqual({
      mediaType: 'tv',
      tmdbId: 22,
    });
    await expect(resolveAnimeMatch(anime, { allowSearch: true })).resolves.toEqual({
      mediaType: 'tv',
      tmdbId: 22,
    });
    expect(calls).toBe(1);
  });

  it('rejects a same-title animation from another decade', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    server.use(
      http.get('https://api.themoviedb.org/3/search/tv', () =>
        HttpResponse.json({
          page: 1,
          total_pages: 1,
          total_results: 1,
          results: [
            {
              id: 303,
              name: 'Frieren',
              original_name: 'Frieren',
              first_air_date: '1993-09-29',
              original_language: 'ja',
              genre_ids: [16],
            },
          ],
        }),
      ),
      http.get('https://api.themoviedb.org/3/search/movie', () =>
        HttpResponse.json({ page: 1, total_pages: 1, total_results: 0, results: [] }),
      ),
    );

    const anime = mapAnime({
      ...untitledRaw,
      id: 999999997,
      title: { romaji: 'Sousou no Frieren', english: 'Frieren', native: null },
    });
    await expect(resolveAnimeMatch(anime, { allowSearch: true })).resolves.toBeNull();
  });

  it('does not search without a TMDB key', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', '');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    let calls = 0;
    server.use(
      http.get('https://api.themoviedb.org/3/search/tv', () => {
        calls += 1;
        return HttpResponse.json({ page: 1, total_pages: 1, total_results: 0, results: [] });
      }),
      http.get('https://api.themoviedb.org/3/search/movie', () => {
        calls += 1;
        return HttpResponse.json({ page: 1, total_pages: 1, total_results: 0, results: [] });
      }),
    );
    const anime = mapAnime({ ...frierenRaw, id: 999999998 });
    await expect(resolveAnimeMatch(anime, { allowSearch: true })).resolves.toBeNull();
    expect(calls).toBe(0);
  });
});
