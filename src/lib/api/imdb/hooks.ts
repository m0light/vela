import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { usePlatform } from '@/lib/platform/provider';
import { qk } from '@/lib/api/query-keys';
import type { MediaSummary, MediaType } from '@/lib/types';
import { fetchImdbRatings, requestImdbRating } from './ratings';
import type { ImdbRatingRequest, ImdbRatingValue, ImdbRatingsMap } from './types';
import { imdbKey } from './types';

export function useImdbStatus() {
  const platform = usePlatform();
  return useQuery({
    queryKey: qk.imdbStatus(),
    queryFn: () => platform.metadata.imdbStatus(),
    staleTime: Infinity,
    gcTime: Infinity,
  });
}

/**
 * Title search through IMDb, mapped back to TMDB summaries. It is deliberately
 * separate from TMDB search so a slow scrape never blocks the main results.
 */
export function useImdbSearch(
  query: string,
  includeAdult: boolean,
  language: string,
  enabled = true,
) {
  const platform = usePlatform();
  return useQuery({
    queryKey: qk.imdbSearch(query, language, includeAdult),
    queryFn: () => platform.metadata.imdbSearch(query, includeAdult, language),
    enabled: enabled && query.trim().length >= 2,
    staleTime: 5 * 60_000,
    gcTime: 30 * 60_000,
    retry: false,
  });
}

function targetsFor(items: MediaSummary[]): ImdbRatingRequest[] {
  const seen = new Set<string>();
  const targets: ImdbRatingRequest[] = [];
  for (const item of items) {
    if (item.id <= 0) continue;
    const key = imdbKey(item.mediaType, item.id);
    if (seen.has(key)) continue;
    seen.add(key);
    targets.push({ mediaType: item.mediaType, tmdbId: item.id });
  }
  return targets;
}

/** Bulk ratings for a grid or screen; the main process resolves TMDB → IMDb ids. */
export function useImdbRatings(
  items: MediaSummary[],
  enabled = true,
): {
  ratings: ImdbRatingsMap;
  isLoading: boolean;
  isError: boolean;
  configured: boolean;
} {
  const status = useImdbStatus();
  const targets = useMemo(() => targetsFor(items), [items]);
  const keys = useMemo(
    () => targets.map((target) => imdbKey(target.mediaType, target.tmdbId)).sort(),
    [targets],
  );
  const query = useQuery({
    queryKey: qk.imdbRatings(keys),
    queryFn: () => fetchImdbRatings(targets),
    enabled: enabled && status.data?.configured === true && targets.length > 0,
    staleTime: 6 * 60 * 60_000,
    gcTime: 24 * 60 * 60_000,
    placeholderData: (previous) => previous,
  });

  return {
    ratings: query.data ?? {},
    isLoading: query.isLoading,
    isError: query.isError,
    configured: status.data?.configured === true,
  };
}

function chartQueryOptions(platform: ReturnType<typeof usePlatform>, mediaType: MediaType) {
  return {
    queryKey: qk.imdbChart(mediaType),
    queryFn: ({ pageParam }: { pageParam: number }) =>
      platform.metadata.imdbChart(mediaType, pageParam),
    initialPageParam: 1,
    getNextPageParam: (lastPage: { hasMore: boolean; page: number }) =>
      lastPage.hasMore ? lastPage.page + 1 : undefined,
    staleTime: 6 * 60 * 60_000,
    gcTime: 24 * 60 * 60_000,
  };
}

/** IMDb popularity results, 250 per page, mapped to TMDB summaries. */
export function useImdbChart(
  mediaType: MediaType,
  enabled = true,
): {
  items: MediaSummary[];
  fetchedAt: number | null;
  isLoading: boolean;
  isError: boolean;
  hasMore: boolean;
  isFetchingMore: boolean;
  loadMore: () => void;
} {
  const platform = usePlatform();
  const query = useInfiniteQuery({
    ...chartQueryOptions(platform, mediaType),
    enabled,
  });
  const pages = query.data?.pages ?? [];

  return {
    items: pages.flatMap((page) => page.items),
    fetchedAt: pages[pages.length - 1]?.fetchedAt ?? null,
    isLoading: query.isLoading,
    isError: query.isError,
    hasMore: query.hasNextPage === true,
    isFetchingMore: query.isFetchingNextPage,
    loadMore: () => {
      if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
    },
  };
}

/**
 * Reuses chart data already loaded by the catalog. It never triggers a scrape
 * on its own, so opening a title directly stays fast.
 */
export function useCachedImdbChartRating(
  mediaType: MediaType,
  imdbId: string | null,
): ImdbRatingValue | null {
  const platform = usePlatform();
  const query = useInfiniteQuery({
    ...chartQueryOptions(platform, mediaType),
    enabled: false,
  });
  if (!imdbId) return null;
  const item = query.data?.pages
    .flatMap((page) => page.items)
    .find((entry) => entry.imdbId === imdbId);
  const rating = item?.imdbRating;
  if (typeof rating !== 'number' || rating <= 0) return null;
  return { rating, votes: item?.imdbVoteCount ?? 0, imdbId };
}

/** One title, used by cards, the hero and the title page. Requests coalesce. */
export function useImdbRating(
  item: MediaSummary | null,
  imdbId?: string | null,
  enabled = true,
): ImdbRatingValue | null {
  const status = useImdbStatus();
  const target = useMemo<ImdbRatingRequest>(
    () => ({
      mediaType: item?.mediaType ?? 'movie',
      tmdbId: item?.id ?? 0,
      ...(imdbId ? { imdbId } : {}),
    }),
    [item?.mediaType, item?.id, imdbId],
  );
  const query = useQuery({
    queryKey: qk.imdbRating(target.mediaType, target.tmdbId),
    queryFn: () => requestImdbRating(target),
    enabled: Boolean(item) && (item?.id ?? 0) > 0 && enabled && status.data?.configured === true,
    staleTime: 6 * 60 * 60_000,
    gcTime: 24 * 60 * 60_000,
  });

  return query.data ?? null;
}
