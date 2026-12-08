import { describe, expect, it } from 'vitest';
import { movie550, providers, show1399, trending } from '@/test/fixtures/tmdb';
import { imageSrcSet, imageUrl } from './images';
import {
  mapAvailability,
  mapDetail,
  mapEpisode,
  mapMediaSummary,
  mapPaged,
  mapPersonDetail,
  mapSeason,
  selectTrailer,
} from './mappers';

describe('mapMediaSummary', () => {
  it('maps movies and TVs with title and year fallbacks', () => {
    expect(mapMediaSummary(movie550, 'movie')).toMatchObject({
      id: 550,
      title: 'Fight Club',
      year: '1999',
      mediaType: 'movie',
      voteAverage: 8.4,
    });
    expect(mapMediaSummary(show1399, 'tv')).toMatchObject({
      id: 1399,
      title: 'Game of Thrones',
      year: '2011',
      mediaType: 'tv',
    });
  });

  it('drops adult, untitled and id-less items unless adult titles are enabled', () => {
    expect(mapMediaSummary({ id: 1, title: 'X', adult: true }, 'movie')).toBeNull();
    expect(
      mapMediaSummary({ id: 1, title: 'X', adult: true }, 'movie', { includeAdult: true }),
    ).toMatchObject({ id: 1, adult: true });
    expect(mapMediaSummary({ id: 1 }, 'movie')).toBeNull();
    expect(mapMediaSummary({ title: 'No id' }, 'movie')).toBeNull();
  });

  it('hides live-action adult and softcore titles but keeps adult animation', () => {
    expect(
      mapMediaSummary({ id: 1, title: 'Live action', adult: true, genre_ids: [] }, 'movie', {
        includeAdult: true,
        filterExplicit: true,
      }),
    ).toBeNull();
    expect(
      mapMediaSummary({ id: 2, title: 'Softcore', softcore: true, genre_ids: [] }, 'movie', {
        filterExplicit: true,
      }),
    ).toBeNull();
    expect(
      mapMediaSummary({ id: 3, title: 'Overflow', adult: true, genre_ids: [16] }, 'tv', {
        includeAdult: true,
        filterExplicit: true,
      }),
    ).toMatchObject({ id: 3, adult: true });
  });

  it('uses media_type from trending results and drops junk', () => {
    const mapped = mapPaged(trending, 'movie');
    expect(mapped).toHaveLength(2);
    expect(mapped.map((item) => item.mediaType)).toEqual(['movie', 'tv']);
    // The adult fixture is live-action, so it stays hidden even when adult
    // metadata is enabled.
    expect(mapPaged(trending, 'movie', { includeAdult: true })).toHaveLength(2);
    expect(
      mapPaged(
        { results: [{ id: 9, title: 'Adult anime', adult: true, genre_ids: [16] }] },
        'movie',
        { includeAdult: true },
      ),
    ).toHaveLength(1);
  });
});

describe('mapDetail', () => {
  it('maps movie detail including cast, trailer candidates and recommendations', () => {
    const detail = mapDetail(movie550, 'movie');
    expect(detail).not.toBeNull();
    expect(detail?.imdbId).toBe('tt0137523');
    expect(detail?.originalTitle).toBe('Fight Club');
    expect(detail?.runtime).toBe(139);
    expect(detail?.cast.map((c) => c.name)).toEqual(['Edward Norton', 'Brad Pitt']);
    expect(detail?.videos).toHaveLength(4);
    expect(selectTrailer(detail?.videos ?? [])?.key).toBe('official-key');
    expect(detail?.recommendations).toHaveLength(1);
  });

  it('prefers aggregate credits for TV and keeps optional fields absent', () => {
    const detail = mapDetail(show1399, 'tv');
    expect(detail?.cast[0]?.character).toBe('Jon Snow');
    expect(detail?.numberOfSeasons).toBe(8);
    expect(detail?.seasons).toHaveLength(1);
    expect(detail?.runtime).toBeNull();
  });
});

describe('season helpers', () => {
  it('maps seasons and episodes with safe defaults', () => {
    const season = mapSeason({
      id: 1,
      season_number: 0,
      air_date: null,
      poster_path: null,
    });
    expect(season).toMatchObject({
      name: 'Season 0',
      overview: '',
      episodeCount: 0,
      airDate: null,
    });
    expect(
      mapEpisode({ id: 5, episode_number: 2, runtime: null, still_path: null, vote_average: 0 }),
    ).toMatchObject({ name: 'Episode 2', seasonNumber: 0, runtime: null });
  });
});

describe('mapAvailability', () => {
  it('groups offers in the documented order and keeps only safe links', () => {
    const availability = mapAvailability(providers, 'US');
    expect(availability.offers.map((offer) => offer.type)).toEqual([
      'free',
      'ads',
      'flatrate',
      'rent',
    ]);
    expect(availability.link).toContain('themoviedb.org');
    expect(mapAvailability(providers, 'DE').link).toBeNull();
  });
});

describe('image helpers', () => {
  it('rejects null and protocol-relative paths', () => {
    expect(imageUrl(null, 'w342')).toBeNull();
    expect(imageUrl('//evil.test/x.jpg', 'w342')).toBeNull();
    expect(imageUrl('/x.jpg', 'w342')).toBe('https://image.tmdb.org/t/p/w342/x.jpg');
    expect(imageSrcSet('/x.jpg', ['w342', 'w500'])).toContain('w500');
  });
});

describe('mapPersonDetail', () => {
  it('keeps one Known for entry per title when credits repeat a role', () => {
    const person = mapPersonDetail({
      id: 819,
      name: 'Edward Norton',
      known_for_department: 'Acting',
      combined_credits: {
        cast: [
          { id: 456, media_type: 'tv', name: 'The Simpsons', popularity: 90 },
          { id: 456, media_type: 'tv', name: 'The Simpsons', popularity: 80 },
          { id: 550, media_type: 'movie', title: 'Fight Club', popularity: 70 },
        ],
      },
    });

    expect(person.knownFor).toHaveLength(2);
    expect(person.knownFor.map((item) => `${item.mediaType}:${item.id}`)).toEqual([
      'tv:456',
      'movie:550',
    ]);
  });
});
