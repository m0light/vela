import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { mapAnimeCards, type AnimeCardItem } from '@/lib/api/anilist/cards';
import { getAnimePage } from '@/lib/api/anilist/queries';
import type { AnimeFilters, AnimePageInfo } from '@/lib/api/anilist/types';
import { qk } from '@/lib/api/query-keys';
import { useSecretStatus } from '@/lib/settings/use-secret-status';
import type { MediaSummary } from '@/lib/types';

const PAGE_SIZE = 30;
const RAIL_SIZE = 12;

export interface AnimeCatalog {
  items: AnimeCardItem[];
  total: number;
  isLoading: boolean;
  isError: boolean;
  hasMore: boolean;
  isFetchingMore: boolean;
  nextPageError: Error | null;
  loadMore: () => void;
  retry: () => void;
}

interface AnimePageCards {
  pageInfo: AnimePageInfo;
  cards: AnimeCardItem[];
}

function cardKey(card: AnimeCardItem): string {
  return card.media ? `${card.media.mediaType}:${card.media.id}` : `anilist:${card.anime.id}`;
}

/** First occurrence wins across pages so a card already on screen never changes. */
function flattenPages(pages: AnimePageCards[]): AnimeCardItem[] {
  const seen = new Set<string>();
  const items: AnimeCardItem[] = [];
  for (const page of pages) {
    for (const card of page.cards) {
      const key = cardKey(card);
      if (seen.has(key)) continue;
      seen.add(key);
      items.push(card);
    }
  }
  return items;
}

export function useAnimeInfinite(filters: AnimeFilters, enabled: boolean): AnimeCatalog {
  const query = useInfiniteQuery({
    queryKey: qk.animeList(filters, enabled),
    queryFn: async ({ pageParam, signal }): Promise<AnimePageCards> => {
      const page = await getAnimePage({ ...filters, page: pageParam, perPage: PAGE_SIZE }, signal);
      return {
        pageInfo: page.pageInfo,
        cards: await mapAnimeCards(page.items, { allowSearch: enabled, signal }),
      };
    },
    initialPageParam: 1,
    getNextPageParam: (last) =>
      last.pageInfo.hasNextPage ? last.pageInfo.currentPage + 1 : undefined,
    enabled,
    retry: false,
    staleTime: 30 * 60_000,
    gcTime: 24 * 60 * 60_000,
  });

  const pages = query.data?.pages ?? [];
  const items = flattenPages(pages);

  return {
    items,
    total: pages[0]?.pageInfo.total ?? 0,
    isLoading: query.isLoading,
    // A failed next page keeps the loaded pages on screen; only an error with
    // nothing to show is a screen-level failure.
    isError: query.isError && pages.length === 0,
    hasMore: query.hasNextPage === true,
    isFetchingMore: query.isFetchingNextPage,
    nextPageError: query.isFetchNextPageError && query.error instanceof Error ? query.error : null,
    loadMore: () => {
      if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
    },
    retry: () => {
      void query.refetch();
    },
  };
}

export function useAnimeRail(enabled = true): MediaSummary[] {
  const { status, isLoading } = useSecretStatus();
  const hasKey = status.tmdb && !isLoading;

  const query = useQuery({
    queryKey: qk.animeRail(hasKey),
    queryFn: async ({ signal }): Promise<MediaSummary[]> => {
      const page = await getAnimePage(
        { page: 1, perPage: RAIL_SIZE * 2, sort: 'POPULARITY_DESC' },
        signal,
      );
      const cards = await mapAnimeCards(page.items, { allowSearch: false, signal });
      const seen = new Set<string>();
      const items: MediaSummary[] = [];
      for (const card of cards) {
        if (!card.media) continue;
        const key = `${card.media.mediaType}:${card.media.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        items.push(card.media);
        if (items.length >= RAIL_SIZE) break;
      }
      return items;
    },
    enabled: enabled && hasKey,
    retry: false,
    staleTime: 30 * 60_000,
    gcTime: 24 * 60 * 60_000,
  });

  return query.data ?? [];
}
