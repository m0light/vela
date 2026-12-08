import { describe, expect, it } from 'vitest';
import { frierenRaw, untitledRaw } from '@/test/fixtures/anilist';
import { animeDisplayTitle, mapAnime, stripAniListHtml, toMediaSummary } from './mappers';

describe('anime mappers', () => {
  it('maps raw media, strips HTML and converts the score', () => {
    const anime = mapAnime(frierenRaw);
    expect(anime).toMatchObject({
      id: 154587,
      popularity: 500000,
      averageScore: 92,
      genres: ['Adventure', 'Drama', 'Fantasy'],
      studios: ['Madhouse'],
    });
    expect(stripAniListHtml(anime.description)).toBe(
      'The elf mage Frieren walks a new road & remembers the past.',
    );

    const media = toMediaSummary(anime, { mediaType: 'tv', tmdbId: 209867 });
    expect(media).toMatchObject({
      id: 209867,
      mediaType: 'tv',
      title: 'Frieren: Beyond Journey’s End',
      posterPath: frierenRaw.coverImage.extraLarge,
      year: '2023',
      voteAverage: 9.2,
      voteCount: 0,
      anilistId: 154587,
      anilistScore: 92,
      animeFormat: 'TV',
    });
  });

  it('falls back to an id label when every title is null', () => {
    const anime = mapAnime(untitledRaw);
    expect(animeDisplayTitle(anime)).toBe('Anime #999999999');
    expect(toMediaSummary(anime, { mediaType: 'tv', tmdbId: 1 }).title).toBe('Anime #999999999');
  });
});
