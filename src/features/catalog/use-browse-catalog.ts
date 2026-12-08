import { useInfiniteQuery } from '@tanstack/react-query';
import { offlineByType } from '@/lib/api/offline/catalog';
import { getBrowsePage, getDiscoverPage } from '@/lib/api/tmdb/endpoints';
import { qk } from '@/lib/api/query-keys';
import { useSettings } from '@/lib/settings/use-settings';
import { useSecretStatus } from '@/lib/settings/use-secret-status';
import type { DiscoverQuery, MediaSummary, MediaType } from '@/lib/types';
import { compactDiscoverQuery } from './browse-filters';

export interface BrowseCatalog {
  items: MediaSummary[];
  limited: boolean;
  mode: 'live' | 'bundled' | 'error';
  isLoading: boolean;
  hasMore: boolean;
  isFetchingMore: boolean;
  hasError: boolean;
  /** Total matches the active query reports, not just the loaded pages. */
  totalResults: number;
  nextPageError: Error | null;
  retry: () => void;
  loadMore: () => void;
}

export function useBrowseCatalog(type: MediaType, filters: DiscoverQuery = {}): BrowseCatalog {
  const { settings } = useSettings();
  const { status, isLoading: statusLoading } = useSecretStatus();
  const hasKey = status.tmdb;
  const country = settings.country;
  const language = settings.language;
  const locale = { language, country };
  const normalized = compactDiscoverQuery(filters);
  const hasFilters = Object.keys(normalized).length > 0;

  const query = useInfiniteQuery({
    queryKey: hasFilters
      ? qk.infiniteDiscover(type, normalized, country, language)
      : qk.infiniteList('popular', type, country, language),
    queryFn: ({ pageParam, signal }) =>
      hasFilters
        ? getDiscoverPage(type, locale, pageParam, normalized, signal)
        : getBrowsePage(type, locale, pageParam, signal),
    initialPageParam: 1,
    getNextPageParam: (lastPage) =>
      lastPage.page < lastPage.totalPages ? lastPage.page + 1 : undefined,
    enabled: hasKey,
  });

  const failed = query.isError;
  const limited = !statusLoading && !hasKey;
  const mode: BrowseCatalog['mode'] = statusLoading
    ? 'live'
    : !hasKey
      ? 'bundled'
      : failed
        ? 'error'
        : 'live';
  const items =
    limited || failed
      ? offlineByType(type)
      : statusLoading
        ? []
        : (query.data?.pages.flatMap((page) => page.items) ?? []);
  const totalResults =
    limited || failed
      ? items.length
      : statusLoading
        ? 0
        : (query.data?.pages[0]?.totalResults ?? 0);

  return {
    items,
    limited,
    mode,
    isLoading: statusLoading || (hasKey && !failed && query.isLoading),
    hasMore: hasKey && !failed && query.hasNextPage,
    isFetchingMore: query.isFetchingNextPage,
    hasError: hasKey && (failed || query.isFetchNextPageError),
    totalResults,
    nextPageError: query.isFetchNextPageError && query.error instanceof Error ? query.error : null,
    retry: () => void query.refetch(),
    loadMore: () => {
      if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
    },
  };
}
