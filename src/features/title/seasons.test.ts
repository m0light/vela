import { describe, expect, it } from 'vitest';
import type { SeasonSummary } from '@/lib/types';
import {
  absoluteEpisodeNumber,
  defaultSeason,
  nextEpisodeTarget,
  seasonTotals,
  visibleSeasons,
} from './seasons';

function season(seasonNumber: number, episodeCount: number): SeasonSummary {
  return {
    id: seasonNumber + 100,
    seasonNumber,
    name: seasonNumber === 0 ? 'Specials' : `Season ${seasonNumber}`,
    overview: '',
    airDate: null,
    posterPath: null,
    episodeCount,
  };
}

describe('visibleSeasons', () => {
  it('orders numbered seasons and puts populated specials last', () => {
    const result = visibleSeasons([season(2, 10), season(0, 3), season(1, 12)]);
    expect(result.map((entry) => entry.seasonNumber)).toEqual([1, 2, 0]);
  });

  it('hides specials that have no episodes', () => {
    expect(visibleSeasons([season(0, 0), season(1, 5)]).map((s) => s.seasonNumber)).toEqual([1]);
  });

  it('keeps specials when they are all the show has', () => {
    expect(visibleSeasons([season(0, 4)]).map((s) => s.seasonNumber)).toEqual([0]);
  });

  it('returns an empty list when seasons are missing', () => {
    expect(visibleSeasons(undefined)).toEqual([]);
  });
});

describe('defaultSeason', () => {
  it('never opens on specials', () => {
    expect(defaultSeason(visibleSeasons([season(0, 3), season(1, 12)]))?.seasonNumber).toBe(1);
  });

  it('falls back to specials when nothing else exists', () => {
    expect(defaultSeason(visibleSeasons([season(0, 4)]))?.seasonNumber).toBe(0);
  });

  it('returns null when there is nothing to show', () => {
    expect(defaultSeason([])).toBeNull();
  });
});

describe('absoluteEpisodeNumber', () => {
  const seasons = [season(1, 12), season(2, 10), season(3, 8)];

  it('counts episodes across earlier seasons', () => {
    expect(absoluteEpisodeNumber(seasons, 1, 5)).toBe(5);
    expect(absoluteEpisodeNumber(seasons, 2, 1)).toBe(13);
    expect(absoluteEpisodeNumber(seasons, 3, 8)).toBe(30);
  });

  it('returns null when an earlier season has no episode count', () => {
    expect(absoluteEpisodeNumber([season(1, 0), season(2, 10)], 2, 1)).toBeNull();
  });

  it('ignores specials when summing', () => {
    expect(absoluteEpisodeNumber([season(0, 99), season(1, 12), season(2, 10)], 2, 1)).toBe(13);
  });

  it('returns null for specials and missing seasons', () => {
    expect(absoluteEpisodeNumber(seasons, 0, 1)).toBeNull();
    expect(absoluteEpisodeNumber(undefined, 1, 1)).toBeNull();
  });
});

describe('nextEpisodeTarget', () => {
  const seasons = [season(0, 3), season(1, 12), season(2, 10)];

  it('moves to the next episode inside the season', () => {
    expect(nextEpisodeTarget(seasons, 1, 4)).toEqual({ season: 1, episode: 5 });
  });

  it('rolls into the next numbered season after the finale', () => {
    expect(nextEpisodeTarget(seasons, 1, 12)).toEqual({ season: 2, episode: 1 });
  });

  it('never rolls from a numbered season into specials', () => {
    expect(nextEpisodeTarget([season(1, 12), season(0, 3)], 1, 12)).toBeNull();
  });

  it('keeps counting when the season length is unknown', () => {
    expect(nextEpisodeTarget([season(1, 0)], 1, 4)).toEqual({ season: 1, episode: 5 });
    expect(nextEpisodeTarget(undefined, 2, 4)).toEqual({ season: 2, episode: 5 });
  });
});

describe('seasonTotals', () => {
  it('excludes specials from both counts', () => {
    expect(seasonTotals([season(0, 5), season(1, 12), season(2, 10)])).toEqual({
      seasons: 2,
      episodes: 22,
    });
  });

  it('reports an unknown episode total rather than a short sum', () => {
    expect(seasonTotals([season(1, 12), season(2, 0)])).toEqual({ seasons: 2, episodes: null });
  });

  it('returns null when only specials exist', () => {
    expect(seasonTotals([season(0, 3)])).toBeNull();
  });
});
