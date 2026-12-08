import { useQuery } from '@tanstack/react-query';
import { getPopularMovies, getPopularTv, getTopRated, getTrending } from '@/lib/api/tmdb/endpoints';
import { qk } from '@/lib/api/query-keys';
import {
  offlinePopularMovies,
  offlinePopularTv,
  offlineTopRated,
  offlineTrending,
} from '@/lib/api/offline/catalog';
import { useSettings } from '@/lib/settings/use-settings';
import { useSecretStatus } from '@/lib/settings/use-secret-status';
import { strings } from '@/lib/strings';
import type { MediaSummary } from '@/lib/types';

export interface HomeRail {
  title: string;
  items: MediaSummary[];
  seeAllTo: string;
  /** True when this rail fell back to bundled samples. */
  isSample: boolean;
}

export type HomeCatalogMode = 'live' | 'bundled' | 'error';

export function useHomeCatalog(): {
  rails: HomeRail[];
  limited: boolean;
  mode: HomeCatalogMode;
  isLoading: boolean;
  hasError: boolean;
  retry: () => void;
} {
  const { settings } = useSettings();
  const { status, isLoading: statusLoading } = useSecretStatus();
  const hasKey = status.tmdb;
  const country = settings.country;
  const language = settings.language;
  const locale = { language, country };

  const trending = useQuery({
    queryKey: qk.trending('week', country, language),
    queryFn: ({ signal }) => getTrending(locale, 'week', 'all', signal),
    enabled: hasKey,
  });
  const movies = useQuery({
    queryKey: qk.list('popular', 'movie', 1, country, language),
    queryFn: ({ signal }) => getPopularMovies(locale, 1, signal),
    enabled: hasKey,
  });
  const tv = useQuery({
    queryKey: qk.list('popular', 'tv', 1, country, language),
    queryFn: ({ signal }) => getPopularTv(locale, 1, signal),
    enabled: hasKey,
  });
  const top = useQuery({
    queryKey: qk.list('top_rated', 'movie', 1, country, language),
    queryFn: ({ signal }) => getTopRated(locale, 'movie', 1, signal),
    enabled: hasKey,
  });

  const failed = trending.isError || movies.isError || tv.isError || top.isError;
  const limited = !statusLoading && !hasKey;
  const mode: HomeCatalogMode = statusLoading
    ? 'live'
    : !hasKey
      ? 'bundled'
      : failed
        ? 'error'
        : 'live';
  const ready = !statusLoading;

  const rails: HomeRail[] = [
    {
      title: strings.home.trending,
      items: !ready ? [] : !hasKey || trending.isError ? offlineTrending() : (trending.data ?? []),
      seeAllTo: '/movies?sort=popularity.desc',
      isSample: !statusLoading && (!hasKey || trending.isError),
    },
    {
      title: strings.home.popularMovies,
      items: !ready ? [] : !hasKey || movies.isError ? offlinePopularMovies() : (movies.data ?? []),
      seeAllTo: '/movies?sort=popularity.desc',
      isSample: !statusLoading && (!hasKey || movies.isError),
    },
    {
      title: strings.home.popularTv,
      items: !ready ? [] : !hasKey || tv.isError ? offlinePopularTv() : (tv.data ?? []),
      seeAllTo: '/tv?sort=popularity.desc',
      isSample: !statusLoading && (!hasKey || tv.isError),
    },
    {
      title: strings.home.topRated,
      items: !ready ? [] : !hasKey || top.isError ? offlineTopRated() : (top.data ?? []),
      seeAllTo: '/movies?sort=vote_average.desc',
      isSample: !statusLoading && (!hasKey || top.isError),
    },
  ];

  return {
    rails,
    limited,
    mode,
    isLoading:
      statusLoading ||
      (hasKey &&
        !failed &&
        (trending.isLoading || movies.isLoading || tv.isLoading || top.isLoading)),
    hasError: hasKey && failed,
    retry: () => {
      void trending.refetch();
      void movies.refetch();
      void tv.refetch();
      void top.refetch();
    },
  };
}
