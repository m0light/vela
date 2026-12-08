import { useQuery } from '@tanstack/react-query';
import { getWatchProviders } from '@/lib/api/tmdb/endpoints';
import { qk } from '@/lib/api/query-keys';
import { useCatalogLocale } from '@/features/title/use-title';
import type { MediaType } from '@/lib/types';

/** Region-scoped streaming services, so the availability filter is data-driven. */
export function useWatchProviders(type: MediaType, enabled = true) {
  const locale = useCatalogLocale();
  return useQuery({
    queryKey: qk.providers(type, locale.country),
    queryFn: ({ signal }) => getWatchProviders(type, locale, signal),
    enabled,
    staleTime: 24 * 60 * 60_000,
    retry: false,
  });
}
