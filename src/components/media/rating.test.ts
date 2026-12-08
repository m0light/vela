import { describe, expect, it } from 'vitest';
import { strings } from '@/lib/strings';
import type { MediaSummary } from '@/lib/types';
import { displayRating } from './rating';

const base: MediaSummary = {
  id: 1,
  mediaType: 'movie',
  title: 'Example',
  overview: '',
  posterPath: null,
  backdropPath: null,
  year: '2025',
  voteAverage: 7.2,
  voteCount: 1200,
  genreIds: [],
  popularity: 0,
  adult: false,
};

describe('displayRating', () => {
  it('prefers a real IMDb rating and labels it IMDb', () => {
    expect(displayRating({ ...base, imdbRating: 8.4, imdbVoteCount: 9000 })).toEqual({
      value: 8.4,
      votes: 9000,
      label: 'IMDb',
      source: 'imdb',
    });
  });

  it('labels TMDB vote averages as TMDB', () => {
    expect(displayRating(base)).toEqual({
      value: 7.2,
      votes: 1200,
      label: 'TMDB',
      source: 'tmdb',
    });
  });

  it('prefers a positive AniList score and labels it honestly', () => {
    expect(
      displayRating({
        ...base,
        anilistScore: 92,
        voteAverage: 7.8,
        voteCount: 1200,
      }),
    ).toEqual({
      value: 9.2,
      votes: 0,
      label: strings.title.anilist,
      source: 'anilist',
    });
  });

  it('returns null when neither source has a rating', () => {
    expect(displayRating({ ...base, voteAverage: 0, voteCount: 0 })).toBeNull();
  });
});
