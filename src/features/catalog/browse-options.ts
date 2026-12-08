import type { MediaType } from '@/lib/types';

/**
 * Sort is a semantic key rather than a raw TMDB value: the same control serves
 * the IMDb chart (local, 250 items per page) and the TMDB catalog (server-side),
 * and the two sources support different orderings.
 */
export type BrowseSort =
  | 'popular'
  | 'top'
  | 'newest'
  | 'oldest'
  | 'grossing'
  | 'ranking'
  | 'imdb'
  | 'votes'
  | 'title'
  | 'runtime';

export type BrowseSource = 'chart' | 'catalog';
export type SortDirection = 'asc' | 'desc';

export const CHART_SORTS: readonly BrowseSort[] = [
  'ranking',
  'imdb',
  'newest',
  'votes',
  'title',
  'runtime',
];

export const CATALOG_SORTS: Record<MediaType, readonly BrowseSort[]> = {
  movie: ['popular', 'top', 'newest', 'oldest', 'grossing'],
  tv: ['popular', 'top', 'newest', 'oldest'],
};

const SORT_KEYS = new Set<string>([...CHART_SORTS, ...CATALOG_SORTS.movie, ...CATALOG_SORTS.tv]);

export function isBrowseSort(value: string | null | undefined): value is BrowseSort {
  return value !== null && value !== undefined && SORT_KEYS.has(value);
}

export function isChartSort(sort: BrowseSort | undefined): boolean {
  return sort !== undefined && CHART_SORTS.includes(sort);
}

/** Sorts that only the local IMDb chart can honour. */
export const CHART_ONLY_SORTS = [
  'ranking',
  'imdb',
  'votes',
  'title',
  'runtime',
] as const satisfies readonly BrowseSort[];

export function isChartOnlySort(sort: BrowseSort | undefined): boolean {
  return sort !== undefined && (CHART_ONLY_SORTS as readonly BrowseSort[]).includes(sort);
}

export const SORT_DEFAULT_DIRECTION: Record<BrowseSort, SortDirection> = {
  popular: 'desc',
  top: 'desc',
  newest: 'desc',
  oldest: 'asc',
  grossing: 'desc',
  ranking: 'asc',
  imdb: 'desc',
  votes: 'desc',
  title: 'asc',
  runtime: 'asc',
};

/** Maps a semantic sort onto the TMDB discover `sort_by` value for one type. */
export function discoverSortFor(type: MediaType, sort: BrowseSort): string {
  const releaseDesc = type === 'movie' ? 'primary_release_date.desc' : 'first_air_date.desc';
  const releaseAsc = type === 'movie' ? 'primary_release_date.asc' : 'first_air_date.asc';
  switch (sort) {
    case 'newest':
      return releaseDesc;
    case 'oldest':
      return releaseAsc;
    case 'top':
      return 'vote_average.desc';
    case 'grossing':
      return 'revenue.desc';
    case 'votes':
      return 'vote_count.desc';
    case 'title':
      return type === 'movie' ? 'original_title.asc' : 'name.asc';
    case 'imdb':
      return 'vote_average.desc';
    default:
      return 'popularity.desc';
  }
}

/** Legacy TMDB sort values still arrive through shared and bookmarked links. */
export const LEGACY_SORT_ALIASES: Record<string, BrowseSort> = {
  'popularity.desc': 'popular',
  'vote_average.desc': 'top',
  'primary_release_date.desc': 'newest',
  'first_air_date.desc': 'newest',
  'primary_release_date.asc': 'oldest',
  'first_air_date.asc': 'oldest',
  'revenue.desc': 'grossing',
  'vote_count.desc': 'votes',
  'title.asc': 'title',
  'original_title.asc': 'title',
  'name.asc': 'title',
  'runtime.asc': 'runtime',
};

export const RATING_VALUES = [7, 8, 9] as const;
export const MIN_VOTE_VALUES = [1000, 5000, 10_000, 25_000] as const;
export const MOVIE_RUNTIME_VALUES = [90, 120, 150] as const;
export const TV_RUNTIME_VALUES = [30, 60, 90] as const;
export const DECADES = [2020, 2010, 2000, 1990, 1980, 1970, 1960, 1950] as const;

export const TV_STATUS_VALUES = {
  returning: 0,
  production: 2,
  ended: 3,
  canceled: 4,
} as const;

export type TvStatusKey = keyof typeof TV_STATUS_VALUES;

export const TV_TYPE_VALUES = {
  documentary: 0,
  miniseries: 2,
  reality: 3,
  scripted: 4,
} as const;

export type TvTypeKey = keyof typeof TV_TYPE_VALUES;

/** Entertainment networks with stable TMDB ids; HBO is 49, Netflix 213, … */
export const TV_NETWORKS = [
  { id: 213, name: 'Netflix' },
  { id: 49, name: 'HBO' },
  { id: 2739, name: 'Disney+' },
  { id: 2552, name: 'Apple TV+' },
  { id: 1024, name: 'Prime Video' },
] as const;

export const LANGUAGE_CODES = [
  'en',
  'es',
  'fr',
  'de',
  'it',
  'ja',
  'ko',
  'hi',
  'pt',
  'zh',
  'ru',
  'sv',
  'da',
  'nl',
  'ar',
] as const;

export type LanguageCode = (typeof LANGUAGE_CODES)[number];

export function isLanguageCode(value: string | null | undefined): value is LanguageCode {
  return (
    value !== null && value !== undefined && (LANGUAGE_CODES as readonly string[]).includes(value)
  );
}

export const COUNTRY_CODES = [
  'US',
  'GB',
  'FR',
  'DE',
  'IT',
  'ES',
  'JP',
  'KR',
  'IN',
  'CN',
  'BR',
  'CA',
  'AU',
  'MX',
  'SE',
  'DK',
  'SA',
  'AE',
  'EG',
  'MA',
] as const;

export type CountryCode = (typeof COUNTRY_CODES)[number];

export function isCountryCode(value: string | null | undefined): value is CountryCode {
  return (
    value !== null && value !== undefined && (COUNTRY_CODES as readonly string[]).includes(value)
  );
}

export function isTvStatusKey(value: string | null | undefined): value is TvStatusKey {
  return value !== null && value !== undefined && value in TV_STATUS_VALUES;
}

export function isTvTypeKey(value: string | null | undefined): value is TvTypeKey {
  return value !== null && value !== undefined && value in TV_TYPE_VALUES;
}

export function isRuntimeValue(type: MediaType, value: number): boolean {
  const values: readonly number[] = type === 'movie' ? MOVIE_RUNTIME_VALUES : TV_RUNTIME_VALUES;
  return values.includes(value);
}

export function isRatingValue(value: number): boolean {
  return (RATING_VALUES as readonly number[]).includes(value);
}

export function isMinVoteValue(value: number): boolean {
  return (MIN_VOTE_VALUES as readonly number[]).includes(value);
}

export function isDecadeValue(value: number): boolean {
  return value >= 1900 && value <= 2090 && value % 10 === 0;
}

export function isNetworkId(value: number): boolean {
  return TV_NETWORKS.some((network) => network.id === value);
}
