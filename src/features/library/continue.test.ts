import { describe, expect, it } from 'vitest';
import {
  buildContinueEntries,
  filterContinueRows,
  groupContinueRows,
  playTargetPath,
  resumePath,
} from './continue';
import type { MediaDetail } from '@/lib/types';
import type { LibraryItem, LibraryStatus, ProgressRow } from '@/lib/db/types';

function row(overrides: Partial<ProgressRow>): ProgressRow {
  return {
    profileId: 1,
    mediaType: 'movie',
    tmdbId: 550,
    season: 0,
    episode: 0,
    positionSeconds: 120,
    durationSeconds: 600,
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function show(overrides: Partial<MediaDetail> = {}): MediaDetail {
  return {
    id: 1399,
    mediaType: 'tv',
    title: 'Game of Thrones',
    overview: '',
    posterPath: null,
    backdropPath: null,
    year: '2011',
    voteAverage: 0,
    voteCount: 0,
    genreIds: [],
    popularity: 0,
    adult: false,
    isSample: false,
    tagline: null,
    runtime: null,
    status: 'Ended',
    genres: [],
    cast: [],
    videos: [],
    recommendations: [],
    similar: [],
    imdbId: null,
    originalTitle: null,
    homepage: null,
    certification: null,
    originalLanguage: null,
    seasons: [
      {
        id: 1,
        seasonNumber: 1,
        name: 'Season 1',
        overview: '',
        airDate: null,
        posterPath: null,
        episodeCount: 10,
      },
    ],
    ...overrides,
  };
}

function saved(
  tmdbId: number,
  status: LibraryStatus,
  mediaType: 'movie' | 'tv' = 'movie',
): LibraryItem {
  return {
    profileId: 1,
    mediaType,
    tmdbId,
    title: `Title ${tmdbId}`,
    posterPath: null,
    addedAt: '2026-01-01T00:00:00.000Z',
    status,
    statusSource: 'user',
    statusChangedAt: '2026-01-01T00:00:00.000Z',
  };
}

describe('continue entries', () => {
  it('keeps only actively watching titles and untracked progress', () => {
    const rows = [
      row({ tmdbId: 1 }),
      row({ tmdbId: 2 }),
      row({ tmdbId: 3 }),
      row({ tmdbId: 4 }),
      row({ tmdbId: 5 }),
    ];
    const visible = filterContinueRows(rows, [
      saved(1, 'watching'),
      saved(2, 'planned'),
      saved(3, 'completed'),
      saved(4, 'dropped'),
    ]);
    expect(visible.map((entry) => entry.tmdbId)).toEqual([1, 5]);
  });

  it('groups episode rows into one title and prefers the unfinished episode', () => {
    const rows = [
      row({ mediaType: 'tv', tmdbId: 1399, season: 1, episode: 2, positionSeconds: 180 }),
      row({ mediaType: 'tv', tmdbId: 1399, season: 1, episode: 1, positionSeconds: 600 }),
      row({ tmdbId: 550 }),
    ];

    const groups = groupContinueRows(rows);
    expect(groups).toHaveLength(2);
    expect(groups[0]).toMatchObject({ key: 'tv:1399', primary: { episode: 2 } });
    expect(groups[0]?.rows).toHaveLength(2);
  });

  it('offers the next episode after the latest one is finished', () => {
    const latest = row({
      mediaType: 'tv',
      tmdbId: 1399,
      season: 1,
      episode: 5,
      positionSeconds: 3720,
      durationSeconds: 3720,
    });
    const groups = groupContinueRows([latest]);
    const entries = buildContinueEntries(groups, [show()]);

    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ nextUp: true, row: { season: 1, episode: 6 } });
  });

  it('drops finished films and finished shows with no later episode', () => {
    const finishedMovie = row({ positionSeconds: 600 });
    const finishedShow = row({
      mediaType: 'tv',
      tmdbId: 1399,
      season: 1,
      episode: 10,
      positionSeconds: 3720,
      durationSeconds: 3720,
    });

    const movieGroups = groupContinueRows([finishedMovie]);
    expect(buildContinueEntries(movieGroups, [undefined])).toHaveLength(0);

    const showGroups = groupContinueRows([finishedShow]);
    expect(buildContinueEntries(showGroups, [show()])).toHaveLength(0);
  });
});

describe('resume paths', () => {
  it('opens movies in the player and shows on the episode', () => {
    expect(resumePath(row({ tmdbId: 550 }))).toBe('/title/movie/550?play=1');
    expect(resumePath(row({ mediaType: 'tv', tmdbId: 1399, season: 2, episode: 3 }))).toBe(
      '/title/tv/1399?season=2&episode=3',
    );
  });

  it('sends a hero Play to the saved episode, the first episode, or the movie player', () => {
    const noRows: ProgressRow[] = [];
    const movie = { mediaType: 'movie' as const, id: 550, isSample: false };
    const showItem = { mediaType: 'tv' as const, id: 1399, isSample: false };

    expect(playTargetPath(movie, undefined, noRows)).toBe('/title/movie/550?play=1');
    expect(playTargetPath(showItem, show(), noRows)).toBe('/title/tv/1399?season=1&episode=1');
    expect(
      playTargetPath(showItem, show(), [
        row({ mediaType: 'tv', tmdbId: 1399, season: 2, episode: 3 }),
      ]),
    ).toBe('/title/tv/1399?season=2&episode=3');
    expect(
      playTargetPath(showItem, show(), [
        row({
          mediaType: 'tv',
          tmdbId: 1399,
          season: 1,
          episode: 5,
          positionSeconds: 3720,
          durationSeconds: 3720,
        }),
      ]),
    ).toBe('/title/tv/1399?season=1&episode=6');
  });

  it('never sends a sample to a player it does not have', () => {
    expect(playTargetPath({ mediaType: 'movie', id: -9001, isSample: true }, undefined, [])).toBe(
      '/title/movie/-9001',
    );
  });
});
