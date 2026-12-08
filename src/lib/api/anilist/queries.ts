import { anilistQuery } from './client';
import { mapAnime } from './mappers';
import type { AnimePageInfo, AnimePageQuery, AnimePageResult, AniListMedia } from './types';

export const ANIME_PAGE_QUERY = `query AnimePage(
  $page: Int
  $perPage: Int
  $sort: [MediaSort]
  $format: [MediaFormat]
  $status: [MediaStatus]
  $season: MediaSeason
  $seasonYear: Int
  $genre: String
  $search: String
) {
  Page(page: $page, perPage: $perPage) {
    pageInfo { currentPage lastPage hasNextPage total perPage }
    media(
      type: ANIME
      sort: $sort
      format_in: $format
      status_in: $status
      season: $season
      seasonYear: $seasonYear
      genre: $genre
      search: $search
      isAdult: false
    ) {
      id
      idMal
      title { romaji english native }
      description(asHtml: false)
      coverImage { extraLarge large color }
      bannerImage
      season
      seasonYear
      format
      status
      episodes
      duration
      averageScore
      meanScore
      popularity
      favourites
      genres
      isAdult
      startDate { year month day }
      studios(isMain: true) { nodes { name } }
    }
  }
}`;

/** GraphQL variables for one page; absent filters are omitted, not sent as null. */
export function animePageVariables(query: AnimePageQuery): Record<string, unknown> {
  return {
    page: query.page,
    perPage: query.perPage,
    sort: [query.sort],
    ...(query.format ? { format: [query.format] } : {}),
    ...(query.status ? { status: [query.status] } : {}),
    ...(query.season ? { season: query.season } : {}),
    ...(query.year === undefined ? {} : { seasonYear: query.year }),
    ...(query.genre ? { genre: query.genre } : {}),
    ...(query.search ? { search: query.search } : {}),
  };
}

/** Stable metadata-cache key for one page of one filter set. */
export function animeListCacheKey(query: AnimePageQuery): string {
  return [
    'list',
    query.sort,
    query.format ?? '',
    query.status ?? '',
    query.season ?? '',
    query.year ?? '',
    query.genre ?? '',
    query.search ?? '',
    query.page,
    query.perPage,
  ].join(':');
}

interface AnimePageResponse {
  Page: {
    pageInfo: AnimePageInfo;
    media: AniListMedia[];
  };
}

export async function getAnimePage(
  query: AnimePageQuery,
  signal?: AbortSignal,
): Promise<AnimePageResult> {
  const result = await anilistQuery<AnimePageResponse>(
    ANIME_PAGE_QUERY,
    animePageVariables(query),
    {
      cacheKey: animeListCacheKey(query),
      ...(signal ? { signal } : {}),
    },
  );
  return {
    pageInfo: result.Page.pageInfo,
    items: (result.Page.media ?? []).map(mapAnime),
  };
}
