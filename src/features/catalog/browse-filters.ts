import { strings } from '@/lib/strings';
import type { DiscoverQuery, Genre, MediaType, WatchProviderOption } from '@/lib/types';
import {
  DECADES,
  LEGACY_SORT_ALIASES,
  TV_NETWORKS,
  TV_STATUS_VALUES,
  TV_TYPE_VALUES,
  discoverSortFor,
  isBrowseSort,
  isChartOnlySort,
  isCountryCode,
  isLanguageCode,
  isMinVoteValue,
  isNetworkId,
  isRatingValue,
  isRuntimeValue,
  isTvStatusKey,
  isTvTypeKey,
  isDecadeValue,
  type BrowseSort,
  type BrowseSource,
  type SortDirection,
} from './browse-options';
import {
  countryLabel,
  decadeLabel,
  languageLabel,
  minVotesLabel,
  networkLabel,
  runtimeLabel,
} from './browse-labels';

/** The full refine-bar state, parsed from and written to the URL. */
export interface BrowseState {
  genres: number[];
  genreMatch: 'any' | 'all';
  excludeGenre?: number | undefined;
  year?: number | undefined;
  decade?: number | undefined;
  rating?: number | undefined;
  minVotes?: number | undefined;
  runtimeMax?: number | undefined;
  language?: string | undefined;
  country?: string | undefined;
  providers: number[];
  status?: number | undefined;
  seriesType?: number | undefined;
  network?: number | undefined;
  sort?: BrowseSort | undefined;
  source?: BrowseSource | undefined;
  dir?: SortDirection | undefined;
  hideSeen: boolean;
  hideDisliked: boolean;
}

export function emptyBrowseState(): BrowseState {
  return {
    genres: [],
    genreMatch: 'any',
    providers: [],
    hideSeen: false,
    hideDisliked: false,
  };
}

interface ReadOptions {
  /** Keeps decade/status values the current options no longer offer. */
  type: MediaType;
}

function readInt(params: URLSearchParams, key: string): number | undefined {
  const raw = params.get(key);
  if (raw === null || raw.trim() === '') return undefined;
  const value = Number(raw);
  return Number.isInteger(value) ? value : undefined;
}

function readIntList(params: URLSearchParams, key: string): number[] {
  const raw = params.get(key);
  if (!raw) return [];
  const seen = new Set<number>();
  const values: number[] = [];
  for (const part of raw.split(',')) {
    const value = Number(part);
    if (!Number.isInteger(value) || value <= 0 || seen.has(value)) continue;
    seen.add(value);
    values.push(value);
  }
  return values;
}

function readSort(value: string | null): BrowseSort | undefined {
  if (value === null || value === '') return undefined;
  if (isBrowseSort(value)) return value;
  return LEGACY_SORT_ALIASES[value];
}

function readSource(value: string | null): BrowseSource | undefined {
  return value === 'chart' || value === 'catalog' ? value : undefined;
}

function readDirection(value: string | null): SortDirection | undefined {
  return value === 'asc' || value === 'desc' ? value : undefined;
}

export function readBrowseState(params: URLSearchParams, options: ReadOptions): BrowseState {
  const year = readInt(params, 'year');
  const decade = readInt(params, 'decade');
  const rating = readInt(params, 'rating');
  const minVotes = readInt(params, 'votes');
  const runtime = readInt(params, 'runtime');
  const excludeGenre = readInt(params, 'without');
  const statusKey = params.get('status');
  const typeKey = params.get('tvtype');
  const language = params.get('lang');
  const country = params.get('origin');
  const network = readInt(params, 'network');
  const sort = readSort(params.get('sort'));
  const source = readSource(params.get('source'));
  const dir = readDirection(params.get('dir'));
  const tvOnly = options.type === 'tv';

  return {
    genres: readIntList(params, 'genre'),
    genreMatch: params.get('match') === 'all' ? 'all' : 'any',
    ...(excludeGenre !== undefined && excludeGenre > 0 ? { excludeGenre } : {}),
    ...(year !== undefined && year >= 1888 && year <= 2100 ? { year } : {}),
    ...(decade !== undefined && isDecadeValue(decade) ? { decade } : {}),
    ...(rating !== undefined && isRatingValue(rating) ? { rating } : {}),
    ...(minVotes !== undefined && isMinVoteValue(minVotes) ? { minVotes } : {}),
    ...(runtime !== undefined && isRuntimeValue(options.type, runtime)
      ? { runtimeMax: runtime }
      : {}),
    ...(isLanguageCode(language) ? { language } : {}),
    ...(isCountryCode(country) ? { country } : {}),
    providers: readIntList(params, 'providers'),
    ...(tvOnly && isTvStatusKey(statusKey) ? { status: TV_STATUS_VALUES[statusKey] } : {}),
    ...(tvOnly && isTvTypeKey(typeKey) ? { seriesType: TV_TYPE_VALUES[typeKey] } : {}),
    ...(tvOnly && network !== undefined && isNetworkId(network) ? { network } : {}),
    ...(sort !== undefined && (options.type === 'movie' || sort !== 'grossing') ? { sort } : {}),
    ...(source !== undefined ? { source } : {}),
    ...(dir !== undefined ? { dir } : {}),
    hideSeen: params.get('hideSeen') === '1',
    hideDisliked: params.get('hideDisliked') === '1',
  };
}

function keyForValue<T extends Record<string, number>>(
  values: T,
  target: number | undefined,
): string | undefined {
  if (target === undefined) return undefined;
  return (Object.keys(values) as (keyof T)[]).find((key) => values[key] === target) as
    string | undefined;
}

export function writeBrowseState(state: BrowseState): URLSearchParams {
  const params = new URLSearchParams();
  if (state.genres.length > 0) params.set('genre', state.genres.join(','));
  if (state.genreMatch === 'all' && state.genres.length > 1) params.set('match', 'all');
  if (state.excludeGenre !== undefined) params.set('without', String(state.excludeGenre));
  if (state.year !== undefined) params.set('year', String(state.year));
  if (state.decade !== undefined) params.set('decade', String(state.decade));
  if (state.rating !== undefined) params.set('rating', String(state.rating));
  if (state.minVotes !== undefined) params.set('votes', String(state.minVotes));
  if (state.runtimeMax !== undefined) params.set('runtime', String(state.runtimeMax));
  if (state.language !== undefined) params.set('lang', state.language);
  if (state.country !== undefined) params.set('origin', state.country);
  if (state.providers.length > 0) params.set('providers', state.providers.join(','));
  const statusKey = keyForValue(TV_STATUS_VALUES, state.status);
  if (statusKey !== undefined) params.set('status', statusKey);
  const typeKey = keyForValue(TV_TYPE_VALUES, state.seriesType);
  if (typeKey !== undefined) params.set('tvtype', typeKey);
  if (state.network !== undefined) params.set('network', String(state.network));
  if (state.sort !== undefined) params.set('sort', state.sort);
  if (state.source !== undefined) params.set('source', state.source);
  if (state.dir !== undefined) params.set('dir', state.dir);
  if (state.hideSeen) params.set('hideSeen', '1');
  if (state.hideDisliked) params.set('hideDisliked', '1');
  return params;
}

export function browseStateSignature(state: BrowseState): string {
  return writeBrowseState(state).toString();
}

const STRUCTURAL_KEYS = [
  'genres',
  'excludeGenre',
  'year',
  'decade',
  'rating',
  'minVotes',
  'runtimeMax',
  'language',
  'country',
  'providers',
  'status',
  'seriesType',
  'network',
] as const satisfies readonly (keyof BrowseState)[];

export function structuralFilterCount(state: BrowseState): number {
  let count = 0;
  if (state.genres.length > 0) count += 1;
  if (state.providers.length > 0) count += 1;
  for (const key of STRUCTURAL_KEYS) {
    if (key === 'genres' || key === 'providers') continue;
    if (state[key] !== undefined) count += 1;
  }
  return count;
}

export function hasStructuralFilters(state: BrowseState): boolean {
  return structuralFilterCount(state) > 0;
}

/**
 * Applies a patch with the rules the URL cannot express: year and decade are
 * mutually exclusive, and a structural filter forces the server-side catalog,
 * so a chart-only sort has to fall back.
 */
export function updateBrowseState(current: BrowseState, patch: Partial<BrowseState>): BrowseState {
  const next: BrowseState = { ...current, ...patch };
  if (patch.year !== undefined) next.decade = undefined;
  if (patch.decade !== undefined) next.year = undefined;
  const structuralChanged = STRUCTURAL_KEYS.some((key) =>
    Object.prototype.hasOwnProperty.call(patch, key),
  );
  if (structuralChanged && isChartOnlySort(next.sort)) next.sort = undefined;
  return next;
}

export function toDiscoverQuery(
  state: BrowseState,
  type: MediaType,
  options: { base?: DiscoverQuery; includeRating?: boolean } = {},
): DiscoverQuery {
  const query: DiscoverQuery = { ...(options.base ?? {}) };
  if (state.genres.length > 0) {
    query.genres = state.genres;
    query.genreMatch = state.genreMatch;
  }
  if (state.excludeGenre !== undefined) query.excludeGenres = [state.excludeGenre];
  if (state.year !== undefined) query.year = state.year;
  if (state.decade !== undefined) {
    query.yearFrom = state.decade;
    query.yearTo = state.decade + 9;
  }
  if (state.rating !== undefined && options.includeRating === true) query.rating = state.rating;
  if (state.minVotes !== undefined) query.minVotes = state.minVotes;
  if (state.runtimeMax !== undefined) query.runtimeMax = state.runtimeMax;
  if (state.language !== undefined) query.language = state.language;
  if (state.country !== undefined) query.country = state.country;
  if (state.providers.length > 0) query.providers = state.providers;
  if (state.status !== undefined) query.status = state.status;
  if (state.seriesType !== undefined) query.seriesType = state.seriesType;
  if (state.network !== undefined) query.network = state.network;
  // Only send a sort when the request is already a discover call or the user
  // picked one; otherwise the popular endpoint keeps serving the default page.
  if (state.sort !== undefined || Object.keys(query).length > 0) {
    query.sort = discoverSortFor(type, state.sort ?? 'popular');
  }
  return query;
}

/** Drops undefined and empty values so query keys stay stable. */
export function compactDiscoverQuery(query: DiscoverQuery): DiscoverQuery {
  const next: DiscoverQuery = {};
  if (query.genre !== undefined) next.genre = query.genre;
  if (query.genres !== undefined && query.genres.length > 0) next.genres = query.genres;
  if (query.genreMatch !== undefined) next.genreMatch = query.genreMatch;
  if (query.excludeGenres !== undefined && query.excludeGenres.length > 0) {
    next.excludeGenres = query.excludeGenres;
  }
  if (query.year !== undefined) next.year = query.year;
  if (query.yearFrom !== undefined) next.yearFrom = query.yearFrom;
  if (query.yearTo !== undefined) next.yearTo = query.yearTo;
  if (query.rating !== undefined) next.rating = query.rating;
  if (query.minVotes !== undefined) next.minVotes = query.minVotes;
  if (query.runtimeMin !== undefined) next.runtimeMin = query.runtimeMin;
  if (query.runtimeMax !== undefined) next.runtimeMax = query.runtimeMax;
  if (query.language !== undefined) next.language = query.language;
  if (query.country !== undefined) next.country = query.country;
  if (query.providers !== undefined && query.providers.length > 0) next.providers = query.providers;
  if (query.status !== undefined) next.status = query.status;
  if (query.seriesType !== undefined) next.seriesType = query.seriesType;
  if (query.network !== undefined) next.network = query.network;
  if (query.sort !== undefined) next.sort = query.sort;
  return next;
}

/** A short human name for a saved view, built from the filters it stores. */
export function describeBrowseState(
  state: BrowseState,
  options: { genres: readonly Genre[]; providers: readonly WatchProviderOption[] },
): string {
  const parts: string[] = [];
  const genreNames = state.genres
    .map((id) => options.genres.find((genre) => genre.id === id)?.name)
    .filter((name): name is string => name !== undefined);
  if (genreNames.length > 0) parts.push(genreNames.join(', '));
  if (state.decade !== undefined) parts.push(decadeLabel(state.decade));
  if (state.year !== undefined) parts.push(String(state.year));
  if (state.rating !== undefined) parts.push(`${state.rating}+`);
  if (state.minVotes !== undefined) parts.push(minVotesLabel(state.minVotes));
  if (state.runtimeMax !== undefined) parts.push(runtimeLabel(state.runtimeMax));
  if (state.language !== undefined) parts.push(languageLabel(state.language));
  if (state.country !== undefined) parts.push(countryLabel(state.country));
  const providerNames = state.providers
    .map((id) => options.providers.find((provider) => provider.id === id)?.name)
    .filter((name): name is string => name !== undefined);
  if (providerNames.length > 0) parts.push(providerNames.join(', '));
  if (state.network !== undefined) parts.push(networkLabel(state.network));
  return parts.length > 0 ? parts.join(' · ') : strings.browse.customView;
}

/** The decade options, newest first, plus any older decade from a shared link. */
export function decadeOptions(state: BrowseState): readonly number[] {
  if (state.decade !== undefined && !(DECADES as readonly number[]).includes(state.decade)) {
    return [state.decade, ...DECADES];
  }
  return DECADES;
}

/** Networks from the curated list; guaranteed unique by id. */
export const browseNetworks = TV_NETWORKS;
