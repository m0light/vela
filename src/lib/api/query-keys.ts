import type { AnimeFilters } from '@/lib/api/anilist/types';
import type { DiscoverQuery, MediaType } from '@/lib/types';

export type DiscoverFilters = DiscoverQuery;

export const qk = {
  trending: (window: 'day' | 'week', country: string, language: string) =>
    ['trending', window, country, language] as const,
  list: (
    kind: 'popular' | 'top_rated' | 'now_playing',
    type: MediaType,
    page: number,
    country: string,
    language: string,
  ) => ['list', kind, type, page, country, language] as const,
  infiniteList: (
    kind: 'popular' | 'top_rated' | 'now_playing',
    type: MediaType,
    country: string,
    language: string,
  ) => ['list', kind, type, 'infinite', country, language] as const,
  discover: (type: MediaType, filters: DiscoverFilters, country: string, language: string) =>
    ['discover', type, filters, country, language] as const,
  infiniteDiscover: (
    type: MediaType,
    filters: DiscoverFilters,
    country: string,
    language: string,
  ) => ['discover', type, filters, country, language, 'infinite'] as const,
  spotlight: (
    type: MediaType,
    kind: 'theaters' | 'upcoming' | 'airing',
    country: string,
    language: string,
  ) => ['spotlight', type, kind, country, language] as const,
  providers: (type: MediaType, country: string) => ['providers', type, country] as const,
  animeList: (filters: AnimeFilters, enabled: boolean) =>
    ['anime', 'list', filters, enabled] as const,
  animeRail: (enabled: boolean) => ['anime', 'rail', enabled] as const,
  imdbStatus: () => ['imdb', 'status'] as const,
  imdbRating: (type: MediaType, id: number) => ['imdb', 'rating', type, id] as const,
  imdbRatings: (keys: string[]) => ['imdb', 'ratings', keys] as const,
  imdbChart: (type: MediaType) => ['imdb', 'chart', type] as const,
  title: (type: MediaType, id: number, language: string, includeAdult = false) =>
    ['title', type, id, language, includeAdult ? 'adult' : 'safe'] as const,
  collection: (id: number, language: string) => ['collection', id, language] as const,
  related: (type: MediaType, id: number, language: string, includeAdult = false) =>
    ['related', type, id, language, includeAdult ? 'adult' : 'safe'] as const,
  season: (showId: number, season: number, language: string) =>
    ['season', showId, season, language] as const,
  credits: (type: MediaType, id: number, language: string) =>
    ['credits', type, id, language] as const,
  availability: (type: MediaType, id: number, country: string, language: string) =>
    ['availability', type, id, country, language] as const,
  search: (q: string, country: string, language: string, includeAdult = false) =>
    ['search', q, country, language, includeAdult ? 'adult' : 'safe'] as const,
  infiniteSearch: (q: string, country: string, language: string, includeAdult = false) =>
    ['search', q, country, language, 'infinite', includeAdult ? 'adult' : 'safe'] as const,
  imdbSearch: (q: string, language: string, includeAdult: boolean) =>
    ['imdb', 'search', q, language, includeAdult ? 'adult' : 'safe'] as const,
  imdbRelated: (imdbId: string, language: string, includeAdult: boolean) =>
    ['imdb', 'related', imdbId, language, includeAdult ? 'adult' : 'safe'] as const,
  person: (id: number, language: string) => ['person', id, language] as const,
  genres: (type: MediaType, language: string) => ['genres', type, language] as const,
  library: (profileId: number) => ['library', profileId] as const,
  progress: (profileId: number) => ['progress', profileId] as const,
  history: (profileId: number) => ['history', profileId] as const,
  ratings: (profileId: number) => ['ratings', profileId] as const,
  rating: (profileId: number, type: MediaType, id: number) =>
    ['rating', profileId, type, id] as const,
  archiveSearch: (collection: string, q: string, page: number) =>
    ['archive', collection, q, page] as const,
  jellyfinItems: (libraryId: string) => ['jellyfin', 'items', libraryId] as const,
};

/** Query prefixes that depend on the metadata locale and must refetch on change. */
export const LOCALE_SCOPED_QUERY_ROOTS = [
  'trending',
  'list',
  'discover',
  'spotlight',
  'providers',
  'title',
  'collection',
  'related',
  'season',
  'credits',
  'availability',
  'search',
  'person',
  'genres',
] as const;
