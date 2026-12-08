import { useMemo } from 'react';
import { mediaKey } from '@/features/catalog/home-rails';
import { useTitleDetail } from '@/features/title/use-title';
import { findSample } from '@/lib/api/offline/catalog';
import { strings } from '@/lib/strings';
import type { HistoryRow, LibraryItem, RatingRow } from '@/lib/db/types';
import type { MediaDetail, MediaSummary, MediaType } from '@/lib/types';

export type RecommendationSource = 'rating' | 'library' | 'history';

export interface RecommendationSeed {
  mediaType: MediaType;
  tmdbId: number;
  source: RecommendationSource;
}

const RECOMMENDATION_LIMIT = 20;

/** Samples have no recommendation metadata, so they are never used as seeds. */
function usable(mediaType: MediaType, tmdbId: number): boolean {
  return findSample(mediaType, tmdbId) === null;
}

/**
 * The strongest taste signal wins: a liked title first, then the newest saved
 * title, then the last thing watched. Dislikes never seed a row.
 */
export function pickRecommendationSeed(
  ratings: readonly RatingRow[],
  library: readonly LibraryItem[],
  history: readonly HistoryRow[],
): RecommendationSeed | null {
  const liked = ratings.find((row) => row.value === 1 && usable(row.mediaType, row.tmdbId));
  if (liked) {
    return { mediaType: liked.mediaType, tmdbId: liked.tmdbId, source: 'rating' };
  }

  const saved = library.find(
    (row) => row.status !== 'dropped' && usable(row.mediaType, row.tmdbId),
  );
  if (saved) {
    return { mediaType: saved.mediaType, tmdbId: saved.tmdbId, source: 'library' };
  }

  const watched = history.find((row) => usable(row.mediaType, row.tmdbId));
  if (watched) {
    return { mediaType: watched.mediaType, tmdbId: watched.tmdbId, source: 'history' };
  }

  return null;
}

/**
 * Recommendation candidates in preference order, filtered against what the
 * profile has already watched, saved or seen elsewhere on the page.
 */
export function selectRecommendations(
  detail: MediaDetail,
  excluded: ReadonlySet<string>,
  limit = RECOMMENDATION_LIMIT,
): MediaSummary[] {
  const seen = new Set(excluded);
  seen.add(mediaKey(detail));

  const picked: MediaSummary[] = [];
  for (const item of [...detail.recommendations, ...detail.similar]) {
    if (picked.length >= limit) break;
    const key = mediaKey(item);
    if (seen.has(key)) continue;
    seen.add(key);
    picked.push(item);
  }
  return picked;
}

export function personalRailTitle(source: RecommendationSource, title: string): string {
  const prefix =
    source === 'rating'
      ? strings.home.becauseYouLiked
      : source === 'library'
        ? strings.home.moreLike
        : strings.home.becauseYouWatched;
  return `${prefix} ${title}`;
}

/**
 * One honest personal rail built from the profile's strongest signal. It
 * resolves a single seed detail so the home page adds one request, not one per
 * recommendation.
 */
export function usePersonalRail({
  ratings,
  library,
  history,
  excluded,
}: {
  ratings: readonly RatingRow[];
  library: readonly LibraryItem[];
  history: readonly HistoryRow[];
  excluded: ReadonlySet<string>;
}): { title: string | null; items: MediaSummary[] } {
  const seed = useMemo(
    () => pickRecommendationSeed(ratings, library, history),
    [ratings, library, history],
  );
  const detail = useTitleDetail(seed?.mediaType ?? 'movie', seed?.tmdbId ?? 0, seed !== null);
  const items = useMemo(
    () => (detail.data ? selectRecommendations(detail.data, excluded) : []),
    [detail.data, excluded],
  );

  return {
    title:
      seed && detail.data && items.length > 0
        ? personalRailTitle(seed.source, detail.data.title)
        : null,
    items,
  };
}
