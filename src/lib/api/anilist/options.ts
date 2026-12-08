import type { AnimeFormat, AnimeSeason, AnimeSort, AnimeStatus } from './types';

export const ANIME_SORTS: readonly AnimeSort[] = [
  'POPULARITY_DESC',
  'SCORE_DESC',
  'TRENDING_DESC',
  'START_DATE_DESC',
  'FAVOURITES_DESC',
];

export const ANIME_FORMATS: readonly AnimeFormat[] = [
  'TV',
  'TV_SHORT',
  'MOVIE',
  'SPECIAL',
  'OVA',
  'ONA',
  'MUSIC',
];

export const ANIME_STATUSES: readonly AnimeStatus[] = [
  'RELEASING',
  'FINISHED',
  'NOT_YET_RELEASED',
  'CANCELLED',
  'HIATUS',
];

export const ANIME_SEASONS: readonly AnimeSeason[] = ['WINTER', 'SPRING', 'SUMMER', 'FALL'];

/** AniList's genre list minus Hentai; the API filters adult entries anyway. */
export const ANIME_GENRES: readonly string[] = [
  'Action',
  'Adventure',
  'Comedy',
  'Drama',
  'Ecchi',
  'Fantasy',
  'Horror',
  'Mahou Shoujo',
  'Mecha',
  'Music',
  'Mystery',
  'Psychological',
  'Romance',
  'Sci-Fi',
  'Slice of Life',
  'Sports',
  'Supernatural',
  'Thriller',
];

function includes<T extends string>(values: readonly T[], value: string | null): value is T {
  return value !== null && (values as readonly string[]).includes(value);
}

export function isAnimeSort(value: string | null): value is AnimeSort {
  return includes(ANIME_SORTS, value);
}

export function isAnimeFormat(value: string | null): value is AnimeFormat {
  return includes(ANIME_FORMATS, value);
}

export function isAnimeStatus(value: string | null): value is AnimeStatus {
  return includes(ANIME_STATUSES, value);
}

export function isAnimeSeason(value: string | null): value is AnimeSeason {
  return includes(ANIME_SEASONS, value);
}
