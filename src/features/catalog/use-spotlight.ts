import { useQuery } from '@tanstack/react-query';
import { getNowPlaying, getOnTheAir, getUpcoming } from '@/lib/api/tmdb/endpoints';
import { qk } from '@/lib/api/query-keys';
import { useCatalogLocale } from '@/features/title/use-title';
import { useSecretStatus } from '@/lib/settings/use-secret-status';
import type { MediaSummary, MediaType } from '@/lib/types';

export type SpotlightKind = 'theaters' | 'upcoming' | 'airing';

/**
 * The page-level shelf that gives Movies and Series distinct identities:
 * theatrical releases for films, this week's episodes for series.
 */
export function useSpotlight(
  type: MediaType,
  kind: SpotlightKind,
  enabled = true,
): { items: MediaSummary[]; isLoading: boolean; isError: boolean } {
  const locale = useCatalogLocale();
  const secrets = useSecretStatus();
  const query = useQuery({
    queryKey: qk.spotlight(type, kind, locale.country, locale.language),
    queryFn: ({ signal }) => {
      if (kind === 'theaters') return getNowPlaying(locale, 1, signal);
      if (kind === 'upcoming') return getUpcoming(locale, 1, signal);
      return getOnTheAir(locale, 1, signal);
    },
    enabled: enabled && secrets.status.tmdb && !secrets.isLoading,
    staleTime: 10 * 60_000,
  });

  return {
    items: (query.data?.items ?? []).slice(0, 12),
    isLoading: enabled && (secrets.isLoading || query.isLoading),
    isError: query.isError,
  };
}
