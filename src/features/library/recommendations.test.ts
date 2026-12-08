import { describe, expect, it } from 'vitest';
import {
  personalRailTitle,
  pickRecommendationSeed,
  selectRecommendations,
} from './recommendations';
import { strings } from '@/lib/strings';
import type { HistoryRow, LibraryItem, RatingRow } from '@/lib/db/types';
import type { MediaDetail, MediaSummary } from '@/lib/types';

function media(id: number, mediaType: 'movie' | 'tv' = 'movie'): MediaSummary {
  return {
    id,
    mediaType,
    title: `Title ${id}`,
    overview: '',
    posterPath: null,
    backdropPath: null,
    year: null,
    voteAverage: 0,
    voteCount: 0,
    genreIds: [],
    popularity: 0,
    adult: false,
  };
}

function rating(tmdbId: number, value: -1 | 1, updatedAt = '2026-01-01T00:00:00.000Z'): RatingRow {
  return { profileId: 1, mediaType: 'movie', tmdbId, value, updatedAt };
}

function saved(
  tmdbId: number,
  addedAt = '2026-01-01T00:00:00.000Z',
  status: LibraryItem['status'] = 'planned',
): LibraryItem {
  return {
    profileId: 1,
    mediaType: 'movie',
    tmdbId,
    title: `Title ${tmdbId}`,
    posterPath: null,
    addedAt,
    status,
    statusSource: 'user',
    statusChangedAt: addedAt,
  };
}

function watched(tmdbId: number, watchedAt = '2026-01-01T00:00:00.000Z'): HistoryRow {
  return {
    id: tmdbId,
    profileId: 1,
    mediaType: 'movie',
    tmdbId,
    season: 0,
    episode: 0,
    sourceId: 'test',
    watchedAt,
  };
}

function detail(recommendations: MediaSummary[], similar: MediaSummary[] = []): MediaDetail {
  return {
    ...media(550),
    isSample: false,
    tagline: null,
    runtime: null,
    status: '',
    genres: [],
    cast: [],
    videos: [],
    recommendations,
    similar,
    imdbId: null,
    originalTitle: null,
    homepage: null,
    certification: null,
    originalLanguage: null,
  };
}

describe('recommendation seed', () => {
  it('prefers a liked title over saved and watched titles', () => {
    expect(pickRecommendationSeed([rating(680, 1)], [saved(550)], [watched(1399)])).toMatchObject({
      mediaType: 'movie',
      tmdbId: 680,
      source: 'rating',
    });
  });

  it('falls back to the newest usable saved title, then history', () => {
    expect(pickRecommendationSeed([], [saved(550)], [watched(1399)])).toMatchObject({
      tmdbId: 550,
      source: 'library',
    });
    expect(pickRecommendationSeed([], [], [watched(1399)])).toMatchObject({
      tmdbId: 1399,
      source: 'history',
    });
  });

  it('ignores dislikes, dropped titles and sample titles that cannot seed a row', () => {
    expect(
      pickRecommendationSeed([rating(-9001, 1), rating(680, -1)], [saved(-9002), saved(550)], []),
    ).toMatchObject({ tmdbId: 550, source: 'library' });
    expect(pickRecommendationSeed([rating(680, -1)], [saved(-9001)], [])).toBeNull();
    expect(
      pickRecommendationSeed([], [saved(550, undefined, 'dropped'), saved(680)], []),
    ).toMatchObject({ tmdbId: 680 });
  });
});

describe('recommendation selection', () => {
  it('merges recommendations with similar titles, removing the seed and excluded', () => {
    const picked = selectRecommendations(
      detail([media(1), media(2)], [media(2), media(3), media(550)]),
      new Set(['movie:2']),
    );

    expect(picked.map((entry) => entry.id)).toEqual([1, 3]);
  });

  it('caps the rail so the home page stays scannable', () => {
    const items = Array.from({ length: 30 }, (_, index) => media(index + 1));
    expect(selectRecommendations(detail(items), new Set(), 5)).toHaveLength(5);
  });

  it('labels the rail by the signal that produced it', () => {
    expect(personalRailTitle('rating', 'Fight Club')).toBe(
      `${strings.home.becauseYouLiked} Fight Club`,
    );
    expect(personalRailTitle('history', 'Fight Club')).toBe(
      `${strings.home.becauseYouWatched} Fight Club`,
    );
  });
});
