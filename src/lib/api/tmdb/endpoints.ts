import type {
  Availability,
  DiscoverQuery,
  MediaDetail,
  MediaCollection,
  MediaSummary,
  MediaType,
  PersonDetail,
  SeasonSummary,
  Episode,
  WatchProviderOption,
} from '@/lib/types';
import { tmdbGet, type TmdbRequestOptions } from './client';
import {
  mapAvailability,
  mapCollection,
  mapDetail,
  mapEpisode,
  mapPaged,
  mapPersonDetail,
  mapSeason,
} from './mappers';
import type {
  TmdbDetail,
  TmdbCollection,
  TmdbMediaItem,
  TmdbPaged,
  TmdbPersonDetail,
  TmdbProvider,
  TmdbSeasonResponse,
  TmdbWatchProviders,
} from './types';

export interface CatalogLocale {
  language: string;
  country: string;
}

export interface SearchOptions {
  signal?: AbortSignal;
  /** Opt-in: TMDB hides titles it marks adult by default. */
  includeAdult?: boolean;
}

export interface RelatedOptions {
  signal?: AbortSignal;
  /** Opt-in adult animation; live-action adult/softcore stays hidden. */
  includeAdult?: boolean;
  /** Recommendations already loaded with the title detail, used as page 1. */
  seedRecommendations?: MediaSummary[];
  /** Genre ids from the source title, used to rank fallback matches. */
  seedGenres?: number[];
  /** Original language of the source title, used to rank fallback matches. */
  seedLanguage?: string | null;
}

export interface RelatedTitles {
  recommendations: MediaSummary[];
  similar: MediaSummary[];
}

/** TMDB's raw top-rated order includes 10.0 titles with a single vote. */
const MIN_TOP_RATED_VOTES = 1_000;
/** Related rails show up to this many titles each. */
const RELATED_LIMIT = 20;

function query(locale: CatalogLocale, extra: Record<string, string> = {}): Record<string, string> {
  return { language: locale.language, ...extra };
}

function requestOptions(signal: AbortSignal | undefined): TmdbRequestOptions {
  return signal ? { signal } : {};
}

async function list(
  path: string,
  locale: CatalogLocale,
  mediaType: MediaType,
  extra: Record<string, string> = {},
  signal?: AbortSignal,
): Promise<MediaSummary[]> {
  const page = await tmdbGet<TmdbPaged<TmdbMediaItem>>(
    path,
    query(locale, extra),
    requestOptions(signal),
  );
  return mapPaged(page, mediaType);
}

/** One page of catalog results plus the paging metadata infinite lists need. */
export interface MediaPage {
  items: MediaSummary[];
  page: number;
  totalPages: number;
  /** Every result the query matched, not just the loaded page. */
  totalResults: number;
}

async function listPage(
  path: string,
  locale: CatalogLocale,
  mediaType: MediaType,
  extra: Record<string, string> = {},
  signal?: AbortSignal,
): Promise<MediaPage> {
  const result = await tmdbGet<TmdbPaged<TmdbMediaItem>>(
    path,
    query(locale, extra),
    requestOptions(signal),
  );
  return {
    items: mapPaged(result, mediaType),
    page: result.page ?? 1,
    totalPages: result.total_pages ?? 1,
    totalResults: result.total_results ?? 0,
  };
}

export function getTrending(
  locale: CatalogLocale,
  window: 'day' | 'week' = 'week',
  type: 'all' | MediaType = 'all',
  signal?: AbortSignal,
): Promise<MediaSummary[]> {
  return list(`/trending/${type}/${window}`, locale, type === 'tv' ? 'tv' : 'movie', {}, signal);
}

/** Popular movies or shows for one page; used by the infinite browse grids. */
export function getBrowsePage(
  type: MediaType,
  locale: CatalogLocale,
  page = 1,
  signal?: AbortSignal,
): Promise<MediaPage> {
  const path = type === 'movie' ? '/movie/popular' : '/tv/popular';
  return listPage(path, locale, type, { page: String(page), region: locale.country }, signal);
}

export function getDiscoverPage(
  type: MediaType,
  locale: CatalogLocale,
  page: number,
  filters: DiscoverQuery,
  signal?: AbortSignal,
): Promise<MediaPage> {
  const extra: Record<string, string> = {
    page: String(page),
    sort_by: filters.sort ?? 'popularity.desc',
    watch_region: locale.country,
  };

  const genres = filters.genres?.length
    ? filters.genres
    : typeof filters.genre === 'number'
      ? [filters.genre]
      : [];
  if (genres.length > 0) {
    extra.with_genres = genres.join(filters.genreMatch === 'all' ? ',' : '|');
  }
  if (filters.excludeGenres && filters.excludeGenres.length > 0) {
    extra.without_genres = filters.excludeGenres.join(',');
  }
  if (typeof filters.rating === 'number') extra['vote_average.gte'] = String(filters.rating);
  const voteFloor = filters.sort === 'vote_average.desc' ? MIN_TOP_RATED_VOTES : 0;
  const minVotes = Math.max(voteFloor, filters.minVotes ?? 0);
  if (minVotes > 0) extra['vote_count.gte'] = String(minVotes);
  if (typeof filters.runtimeMin === 'number')
    extra['with_runtime.gte'] = String(filters.runtimeMin);
  if (typeof filters.runtimeMax === 'number')
    extra['with_runtime.lte'] = String(filters.runtimeMax);
  if (filters.language) extra.with_original_language = filters.language;
  if (filters.country) extra.with_origin_country = filters.country;
  if (filters.providers && filters.providers.length > 0) {
    extra.with_watch_providers = filters.providers.join('|');
    extra.with_watch_monetization_types = 'flatrate|free|ads';
  }
  if (typeof filters.status === 'number') extra.with_status = String(filters.status);
  if (typeof filters.seriesType === 'number') extra.with_type = String(filters.seriesType);
  if (typeof filters.network === 'number') extra.with_networks = String(filters.network);

  const dateField = type === 'movie' ? 'primary_release_date' : 'first_air_date';
  if (typeof filters.year === 'number') {
    if (type === 'movie') extra.primary_release_year = String(filters.year);
    else extra.first_air_date_year = String(filters.year);
  } else {
    if (typeof filters.yearFrom === 'number') {
      extra[`${dateField}.gte`] = `${filters.yearFrom}-01-01`;
    }
    if (typeof filters.yearTo === 'number') {
      extra[`${dateField}.lte`] = `${filters.yearTo}-12-31`;
    }
  }

  return listPage(`/discover/${type}`, locale, type, extra, signal);
}

/** Films in cinemas for the configured region. */
export function getNowPlaying(
  locale: CatalogLocale,
  page = 1,
  signal?: AbortSignal,
): Promise<MediaPage> {
  return listPage(
    '/movie/now_playing',
    locale,
    'movie',
    { page: String(page), region: locale.country },
    signal,
  );
}

/** Films with a future release date for the configured region. */
export function getUpcoming(
  locale: CatalogLocale,
  page = 1,
  signal?: AbortSignal,
): Promise<MediaPage> {
  return listPage(
    '/movie/upcoming',
    locale,
    'movie',
    { page: String(page), region: locale.country },
    signal,
  );
}

/** Series with an episode airing in the next week. */
export function getOnTheAir(
  locale: CatalogLocale,
  page = 1,
  signal?: AbortSignal,
): Promise<MediaPage> {
  return listPage('/tv/on_the_air', locale, 'tv', { page: String(page) }, signal);
}

/** Services TMDB knows for this region, sorted by name. */
export async function getWatchProviders(
  type: MediaType,
  locale: CatalogLocale,
  signal?: AbortSignal,
): Promise<WatchProviderOption[]> {
  const raw = await tmdbGet<{ results?: TmdbProvider[] }>(
    `/watch/providers/${type}`,
    query(locale, { watch_region: locale.country }),
    requestOptions(signal),
  );
  const seen = new Set<number>();
  return (raw.results ?? [])
    .filter((provider) => {
      if (typeof provider.provider_id !== 'number' || !provider.provider_name) return false;
      if (seen.has(provider.provider_id)) return false;
      seen.add(provider.provider_id);
      return true;
    })
    .map((provider) => ({ id: provider.provider_id, name: provider.provider_name }))
    .sort((left, right) => left.name.localeCompare(right.name));
}

export function getPopularMovies(
  locale: CatalogLocale,
  page = 1,
  signal?: AbortSignal,
): Promise<MediaSummary[]> {
  return list(
    '/movie/popular',
    locale,
    'movie',
    { page: String(page), region: locale.country },
    signal,
  );
}

export function getPopularTv(
  locale: CatalogLocale,
  page = 1,
  signal?: AbortSignal,
): Promise<MediaSummary[]> {
  return list('/tv/popular', locale, 'tv', { page: String(page) }, signal);
}

export function getTopRated(
  locale: CatalogLocale,
  mediaType: MediaType,
  page = 1,
  signal?: AbortSignal,
): Promise<MediaSummary[]> {
  const path = mediaType === 'movie' ? '/movie/top_rated' : '/tv/top_rated';
  return list(path, locale, mediaType, { page: String(page), region: locale.country }, signal);
}

export async function getTitle(
  type: MediaType,
  id: number,
  locale: CatalogLocale,
  signal?: AbortSignal,
  includeAdult = false,
): Promise<MediaDetail | null> {
  const append =
    type === 'movie'
      ? 'credits,videos,recommendations,external_ids,release_dates'
      : 'credits,aggregate_credits,videos,recommendations,external_ids,content_ratings';
  const raw = await tmdbGet<TmdbDetail>(
    `/${type}/${id}`,
    query(locale, {
      append_to_response: append,
      ...(includeAdult ? { include_adult: 'true' } : {}),
    }),
    requestOptions(signal),
  );
  return mapDetail(raw, type, locale.country, { includeAdult });
}

/** Every film in a TMDB collection, used by the franchise page. */
export async function getCollection(
  id: number,
  locale: CatalogLocale,
  signal?: AbortSignal,
): Promise<MediaCollection | null> {
  const raw = await tmdbGet<TmdbCollection>(
    `/collection/${id}`,
    query(locale),
    requestOptions(signal),
  );
  return mapCollection(raw);
}

export async function getSeason(
  showId: number,
  season: number,
  locale: CatalogLocale,
  signal?: AbortSignal,
): Promise<SeasonSummary> {
  const raw = await tmdbGet<TmdbSeasonResponse>(
    `/tv/${showId}/season/${season}`,
    query(locale),
    requestOptions(signal),
  );
  return mapSeason(raw);
}

export async function getEpisodes(
  showId: number,
  season: number,
  locale: CatalogLocale,
  signal?: AbortSignal,
): Promise<Episode[]> {
  const raw = await tmdbGet<TmdbSeasonResponse>(
    `/tv/${showId}/season/${season}`,
    query(locale),
    requestOptions(signal),
  );
  return (raw.episodes ?? []).map(mapEpisode);
}

export async function getAvailability(
  type: MediaType,
  id: number,
  locale: CatalogLocale,
  signal?: AbortSignal,
): Promise<Availability> {
  const raw = await tmdbGet<TmdbWatchProviders>(
    `/${type}/${id}/watch/providers`,
    query(locale),
    requestOptions(signal),
  );
  return mapAvailability(raw, locale.country);
}

export function getGenres(
  type: MediaType,
  locale: CatalogLocale,
  signal?: AbortSignal,
): Promise<{ id: number; name: string }[]> {
  return tmdbGet<{ genres: { id: number; name: string }[] }>(
    `/genre/${type}/list`,
    query(locale),
    requestOptions(signal),
  ).then((result) => result.genres ?? []);
}

export async function getPerson(
  id: number,
  locale: CatalogLocale,
  signal?: AbortSignal,
): Promise<PersonDetail | null> {
  const raw = await tmdbGet<TmdbPersonDetail>(
    `/person/${id}`,
    query(locale, { append_to_response: 'combined_credits' }),
    requestOptions(signal),
  );
  if (typeof raw.id !== 'number' || !raw.name) return null;
  return mapPersonDetail(raw);
}

export async function searchTitlesPage(
  q: string,
  locale: CatalogLocale,
  page = 1,
  options: SearchOptions = {},
): Promise<MediaPage> {
  const includeAdult = options.includeAdult === true;
  const result = await tmdbGet<TmdbPaged<TmdbMediaItem>>(
    '/search/multi',
    query(locale, {
      query: q,
      page: String(page),
      ...(includeAdult ? { include_adult: 'true' } : {}),
    }),
    { cacheTtlMs: 0, ...(options.signal ? { signal: options.signal } : {}) },
  );
  // /search/multi also returns people and collections; only movies and shows are navigable.
  const titles = (result.results ?? []).filter(
    (item) => item.media_type === 'movie' || item.media_type === 'tv',
  );
  return {
    items: mapPaged({ ...result, results: titles }, 'movie', {
      includeAdult,
      filterExplicit: true,
    }),
    page: result.page ?? page,
    totalPages: result.total_pages ?? 1,
    totalResults: result.total_results ?? 0,
  };
}

export async function searchTitles(
  q: string,
  locale: CatalogLocale,
  page = 1,
  options: SearchOptions = {},
): Promise<MediaSummary[]> {
  return (await searchTitlesPage(q, locale, page, options)).items;
}

function titleKey(item: MediaSummary): string {
  return `${item.mediaType}:${item.id}`;
}

function uniqueTitles(items: MediaSummary[], exclude: Set<string> = new Set()): MediaSummary[] {
  const seen = new Set(exclude);
  const result: MediaSummary[] = [];
  for (const item of items) {
    const key = titleKey(item);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }
  return result;
}

function relatedScore(item: MediaSummary, genres: number[], language: string | null): number {
  const sharedGenres = item.genreIds.filter((genre) => genres.includes(genre)).length;
  const languageBoost = language !== null && item.originalLanguage === language ? 2 : 0;
  const voteBoost = Math.min(item.voteCount, 5_000) / 1_000;
  const popularityBoost = Math.min(item.popularity, 100) / 50;
  return sharedGenres * 10 + languageBoost + voteBoost + popularityBoost;
}

function rankRelated(
  items: MediaSummary[],
  genres: number[],
  language: string | null,
): MediaSummary[] {
  return [...items].sort(
    (left, right) =>
      relatedScore(right, genres, language) - relatedScore(left, genres, language) ||
      right.voteCount - left.voteCount,
  );
}

async function relatedPage(
  type: MediaType,
  id: number,
  kind: 'recommendations' | 'similar',
  page: number,
  locale: CatalogLocale,
  options: RelatedOptions,
): Promise<MediaSummary[]> {
  const includeAdult = options.includeAdult === true;
  try {
    const result = await tmdbGet<TmdbPaged<TmdbMediaItem>>(
      `/${type}/${id}/${kind}`,
      query(locale, {
        page: String(page),
        ...(includeAdult ? { include_adult: 'true' } : {}),
      }),
      requestOptions(options.signal),
    );
    return mapPaged(result, type, { includeAdult, filterExplicit: true });
  } catch {
    return [];
  }
}

/** Genre/language fallback for titles with too few TMDB recommendations. */
async function relatedDiscovery(
  type: MediaType,
  id: number,
  locale: CatalogLocale,
  options: RelatedOptions,
): Promise<MediaSummary[]> {
  const genre = options.seedGenres?.[0];
  if (typeof genre !== 'number') return [];
  const includeAdult = options.includeAdult === true;
  const language = options.seedLanguage ?? null;

  try {
    const result = await tmdbGet<TmdbPaged<TmdbMediaItem>>(
      `/discover/${type}`,
      query(locale, {
        page: '1',
        sort_by: 'popularity.desc',
        'vote_count.gte': type === 'tv' ? '20' : '50',
        with_genres: String(genre),
        ...(language ? { with_original_language: language } : {}),
        ...(includeAdult ? { include_adult: 'true' } : {}),
      }),
      requestOptions(options.signal),
    );
    return mapPaged(result, type, { includeAdult, filterExplicit: true }).filter(
      (item) => item.id !== id,
    );
  } catch {
    return [];
  }
}

/**
 * Better "More like this" / "Similar titles" rails. TMDB's `/similar` endpoint
 * is noisy for many titles, so pages 1-3 of `/recommendations` drive the rails:
 * page 1 keeps TMDB's order for "More like this", while pages 2-3 are ranked
 * against the source genres/language for "Similar titles". A similar/genre
 * fallback fills the remaining slots when recommendations are sparse.
 */
export async function getRelatedTitles(
  type: MediaType,
  id: number,
  locale: CatalogLocale,
  options: RelatedOptions = {},
): Promise<RelatedTitles> {
  const sourceKey = `${type}:${id}`;
  const seedGenres = options.seedGenres ?? [];
  const seedLanguage = options.seedLanguage ?? null;
  const seedRecommendations = options.seedRecommendations ?? [];

  const [firstPage, secondPage, thirdPage] = await Promise.all([
    seedRecommendations.length > 0
      ? Promise.resolve(seedRecommendations)
      : relatedPage(type, id, 'recommendations', 1, locale, options),
    relatedPage(type, id, 'recommendations', 2, locale, options),
    relatedPage(type, id, 'recommendations', 3, locale, options),
  ]);

  const recommendationPool = uniqueTitles(
    [...firstPage, ...secondPage, ...thirdPage],
    new Set([sourceKey]),
  );
  const recommendationIds = new Set(recommendationPool.map(titleKey));
  const secondaryPool = rankRelated(
    recommendationPool.slice(RELATED_LIMIT),
    seedGenres,
    seedLanguage,
  );

  let fallbackPool: MediaSummary[] = [];
  // Pages 2-3 already fill the second rail; only fall back to the noisier
  // similar endpoint when there are not enough recommendations.
  if (recommendationPool.length < RELATED_LIMIT * 2) {
    const similarPage = await relatedPage(type, id, 'similar', 1, locale, options);
    fallbackPool = rankRelated(
      uniqueTitles(similarPage, new Set([sourceKey, ...recommendationIds])),
      seedGenres,
      seedLanguage,
    );
  }

  if (recommendationPool.length < RELATED_LIMIT && seedGenres.length > 0) {
    const discovered = await relatedDiscovery(type, id, locale, options);
    const discoveredIds = new Set([sourceKey, ...recommendationIds, ...fallbackPool.map(titleKey)]);
    fallbackPool = [
      ...fallbackPool,
      ...uniqueTitles(rankRelated(discovered, seedGenres, seedLanguage), discoveredIds),
    ];
  }

  const recommendations = recommendationPool.slice(0, RELATED_LIMIT);
  const pending = [...secondaryPool, ...fallbackPool].filter(
    (item) => !recommendations.some((existing) => titleKey(existing) === titleKey(item)),
  );
  while (recommendations.length < RELATED_LIMIT && pending.length > 0) {
    const next = pending.shift();
    if (next) recommendations.push(next);
  }

  const used = new Set([sourceKey, ...recommendations.map(titleKey)]);
  const similar = uniqueTitles(pending, used).slice(0, RELATED_LIMIT);

  return { recommendations, similar };
}
