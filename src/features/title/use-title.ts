import { useQuery } from '@tanstack/react-query';
import {
  getAvailability,
  getCollection,
  getEpisodes,
  getGenres,
  getPerson,
  getRelatedTitles,
  getTitle,
} from '@/lib/api/tmdb/endpoints';
import { findSample, sampleDetail } from '@/lib/api/offline/catalog';
import { qk } from '@/lib/api/query-keys';
import { usePlatform } from '@/lib/platform/provider';
import { useIncludeAdult } from '@/lib/settings/use-include-adult';
import { useSettings } from '@/lib/settings/use-settings';
import type { MediaDetail, MediaType } from '@/lib/types';

export interface CatalogLocale {
  language: string;
  country: string;
}

export function useCatalogLocale(): CatalogLocale {
  const { settings } = useSettings();
  return { language: settings.language, country: settings.country };
}

export function titleDetailOptions(
  mediaType: MediaType,
  id: number,
  locale: CatalogLocale,
  includeAdult: boolean,
) {
  const sample = findSample(mediaType, id);
  return {
    queryKey: qk.title(mediaType, id, locale.language, includeAdult),
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      sample
        ? Promise.resolve(sampleDetail(sample))
        : getTitle(mediaType, id, locale, signal, includeAdult),
    staleTime: sample ? Infinity : 30 * 60_000,
  };
}

export function useTitleDetail(mediaType: MediaType, id: number, enabled: boolean) {
  const locale = useCatalogLocale();
  const includeAdult = useIncludeAdult();
  return useQuery({
    ...titleDetailOptions(mediaType, id, locale, includeAdult),
    enabled,
  });
}

/** Franchise parts for the collection route. */
export function useCollection(id: number, enabled = true) {
  const locale = useCatalogLocale();
  return useQuery({
    queryKey: qk.collection(id, locale.language),
    queryFn: ({ signal }) => getCollection(id, locale, signal),
    enabled: enabled && id > 0,
    staleTime: 60 * 60_000,
  });
}

/**
 * Deeper related rails for the title page: recommendations beyond the first
 * page, with a ranked similar/genre fallback. It never runs for samples or the
 * lightweight detail queries used by cards and the home rails.
 */
export function useRelatedTitles(detail: MediaDetail | null | undefined, enabled = true) {
  const locale = useCatalogLocale();
  const includeAdult = useIncludeAdult();
  return useQuery({
    queryKey: qk.related(
      detail?.mediaType ?? 'movie',
      detail?.id ?? 0,
      locale.language,
      includeAdult,
    ),
    queryFn: ({ signal }) => {
      if (!detail) throw new Error('No title detail');
      return getRelatedTitles(detail.mediaType, detail.id, locale, {
        includeAdult,
        signal,
        seedRecommendations: detail.recommendations,
        seedGenres: detail.genres.map((genre) => genre.id),
        seedLanguage: detail.originalLanguage ?? null,
      });
    },
    enabled: enabled && Boolean(detail) && detail?.isSample !== true,
    staleTime: 60 * 60_000,
    gcTime: 24 * 60 * 60_000,
  });
}

/**
 * IMDb's own "More like this" list for the first related rail. It is available
 * in the desktop shell only; the browser preview returns an empty list and the
 * TMDB recommendation rail stays as the fallback.
 */
export function useImdbRelated(detail: MediaDetail | null | undefined, enabled = true) {
  const platform = usePlatform();
  const locale = useCatalogLocale();
  const includeAdult = useIncludeAdult();
  const imdbId = detail?.imdbId ?? null;
  return useQuery({
    queryKey: qk.imdbRelated(imdbId ?? '', locale.language, includeAdult),
    queryFn: () => platform.metadata.imdbRelated(imdbId ?? '', includeAdult, locale.language),
    enabled:
      enabled &&
      Boolean(detail) &&
      detail?.isSample !== true &&
      typeof imdbId === 'string' &&
      imdbId.length > 0,
    staleTime: 6 * 60 * 60_000,
    gcTime: 24 * 60 * 60_000,
    retry: false,
  });
}

export function useAvailability(mediaType: MediaType, id: number, enabled: boolean) {
  const locale = useCatalogLocale();
  const sample = findSample(mediaType, id);
  return useQuery({
    queryKey: qk.availability(mediaType, id, locale.country, locale.language),
    queryFn: ({ signal }) => getAvailability(mediaType, id, locale, signal),
    enabled: enabled && !sample,
    staleTime: 6 * 60 * 60_000,
  });
}

export function useSeasonEpisodes(showId: number, season: number | null, enabled: boolean) {
  const locale = useCatalogLocale();
  const sample = findSample('tv', showId);
  return useQuery({
    queryKey: qk.season(showId, season ?? 0, locale.language),
    queryFn: ({ signal }) => getEpisodes(showId, season ?? 0, locale, signal),
    enabled: enabled && season !== null && !sample,
    staleTime: 30 * 60_000,
  });
}

export function usePersonDetail(id: number, enabled: boolean) {
  const locale = useCatalogLocale();
  return useQuery({
    queryKey: qk.person(id, locale.language),
    queryFn: ({ signal }) => getPerson(id, locale, signal),
    enabled,
    staleTime: 30 * 60_000,
  });
}

export function useGenres(type: MediaType) {
  const locale = useCatalogLocale();
  return useQuery({
    queryKey: qk.genres(type, locale.language),
    queryFn: ({ signal }) => getGenres(type, locale, signal),
    staleTime: 24 * 60 * 60_000,
  });
}
