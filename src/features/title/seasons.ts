import type { SeasonSummary } from '@/lib/types';

/**
 * Season and episode numbering, independent of any component.
 *
 * TMDB's `number_of_seasons` / `number_of_episodes` count Specials (season 0),
 * while the picker hides them, so the two numbers disagree on shows that have
 * them — common for anime, which also splits cours into separate seasons.
 * These helpers keep the header, the picker and the episode list agreeing.
 */

function bySeasonNumber(a: SeasonSummary, b: SeasonSummary): number {
  return a.seasonNumber - b.seasonNumber;
}

/**
 * Seasons the picker should show: numbered seasons in order, then Specials
 * only when they actually contain episodes. Specials go last so a show never
 * opens on "Specials".
 */
export function visibleSeasons(seasons: readonly SeasonSummary[] | undefined): SeasonSummary[] {
  if (!seasons || seasons.length === 0) return [];

  const numbered = seasons.filter((season) => season.seasonNumber > 0).sort(bySeasonNumber);
  const specials = seasons
    .filter((season) => season.seasonNumber <= 0 && season.episodeCount > 0)
    .sort(bySeasonNumber);

  return [...numbered, ...specials];
}

/** First numbered season, so the initial tab is never "Specials". */
export function defaultSeason(seasons: readonly SeasonSummary[]): SeasonSummary | null {
  return seasons.find((season) => season.seasonNumber > 0) ?? seasons.at(0) ?? null;
}

export interface EpisodeTarget {
  season: number;
  episode: number;
}

/**
 * The episode that follows the one just finished, rolling into the next
 * numbered season. Specials are never picked as the follow-up, because they
 * sit outside the normal watch order and usually belong at the end of the
 * season tabs instead. Returns null when the show has no later episode.
 */
export function nextEpisodeTarget(
  seasons: readonly SeasonSummary[] | undefined,
  seasonNumber: number,
  episodeNumber: number,
): EpisodeTarget | null {
  const current = seasons?.find((season) => season.seasonNumber === seasonNumber);
  if (!current || current.episodeCount <= 0 || episodeNumber < current.episodeCount) {
    return { season: seasonNumber, episode: episodeNumber + 1 };
  }

  const next = (seasons ?? [])
    .filter(
      (season) =>
        season.seasonNumber > seasonNumber && season.seasonNumber > 0 && season.episodeCount > 0,
    )
    .sort(bySeasonNumber)[0];

  return next ? { season: next.seasonNumber, episode: 1 } : null;
}

/**
 * Episode number counted across the whole show, which is how anime is usually
 * catalogued ("episode 17", not "season 2 episode 5").
 *
 * Returns null when an earlier season has no recorded episode count: a partial
 * sum would be wrong, and a wrong number is worse than no number.
 * The first season is the identity mapping, so callers can compare it against
 * the local episode number to decide whether to show it at all.
 */
export function absoluteEpisodeNumber(
  seasons: readonly { seasonNumber: number; episodeCount: number }[] | undefined,
  seasonNumber: number,
  episodeNumber: number,
): number | null {
  if (!seasons || seasons.length === 0) return null;
  if (seasonNumber <= 0 || !Number.isInteger(episodeNumber)) return null;

  const earlier = seasons.filter(
    (season) => season.seasonNumber > 0 && season.seasonNumber < seasonNumber,
  );
  if (earlier.length === 0) return episodeNumber;

  let offset = 0;
  for (const season of earlier) {
    if (season.episodeCount <= 0) return null;
    offset += season.episodeCount;
  }
  return offset + episodeNumber;
}

/**
 * Counts for the hero line. Specials are excluded so the header matches the
 * picker. `episodes` is null when any season lacks a count, letting the caller
 * fall back to TMDB's own total instead of showing a short sum.
 */
export function seasonTotals(
  seasons: readonly SeasonSummary[] | undefined,
): { seasons: number; episodes: number | null } | null {
  const numbered = (seasons ?? []).filter((season) => season.seasonNumber > 0);
  if (numbered.length === 0) return null;

  const complete = numbered.every((season) => season.episodeCount > 0);
  return {
    seasons: numbered.length,
    episodes: complete ? numbered.reduce((sum, season) => sum + season.episodeCount, 0) : null,
  };
}
