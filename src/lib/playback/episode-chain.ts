/** Navigation between episodes without closing the player. */
export interface KeyedEpisode {
  key: string;
}

export interface EpisodeNeighbors<T extends KeyedEpisode> {
  /** Position of the active episode, or `-1` when it is not in the list. */
  index: number;
  previous: T | null;
  next: T | null;
}

/**
 * Finds the neighbours of the active episode. A season boundary is a missing
 * neighbour, not a wrap-around: starting the first episode again after the
 * finale is never what the viewer meant.
 */
export function findEpisodeNeighbors<T extends KeyedEpisode>(
  episodes: readonly T[],
  key: string,
): EpisodeNeighbors<T> {
  const index = episodes.findIndex((episode) => episode.key === key);
  if (index === -1) return { index: -1, previous: null, next: null };

  return {
    index,
    previous: index > 0 ? (episodes[index - 1] ?? null) : null,
    next: index < episodes.length - 1 ? (episodes[index + 1] ?? null) : null,
  };
}
