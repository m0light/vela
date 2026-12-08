export type AnimeFormat = 'TV' | 'TV_SHORT' | 'MOVIE' | 'SPECIAL' | 'OVA' | 'ONA' | 'MUSIC';

export type AnimeStatus = 'FINISHED' | 'RELEASING' | 'NOT_YET_RELEASED' | 'CANCELLED' | 'HIATUS';

export type AnimeSeason = 'WINTER' | 'SPRING' | 'SUMMER' | 'FALL';

export type AnimeSort =
  'POPULARITY_DESC' | 'SCORE_DESC' | 'TRENDING_DESC' | 'START_DATE_DESC' | 'FAVOURITES_DESC';

export interface AniListTitle {
  romaji: string | null;
  english: string | null;
  native: string | null;
}

export interface AniListDate {
  year: number | null;
  month: number | null;
  day: number | null;
}

export interface AniListCoverImage {
  extraLarge: string | null;
  large: string | null;
  color: string | null;
}

export interface AniListStudioConnection {
  nodes: { name: string }[];
}

/** Raw AniList GraphQL shape. Only the API layer imports this. */
export interface AniListMedia {
  id: number;
  idMal: number | null;
  title: AniListTitle;
  description: string | null;
  coverImage: AniListCoverImage;
  bannerImage: string | null;
  season: AnimeSeason | null;
  seasonYear: number | null;
  format: AnimeFormat | null;
  status: AnimeStatus | null;
  episodes: number | null;
  duration: number | null;
  averageScore: number | null;
  meanScore: number | null;
  popularity: number | null;
  favourites: number | null;
  genres: string[] | null;
  isAdult: boolean | null;
  startDate: AniListDate | null;
  studios: AniListStudioConnection | null;
}

export interface AnimeSummary {
  id: number;
  idMal: number | null;
  title: AniListTitle;
  description: string | null;
  coverImage: AniListCoverImage;
  bannerImage: string | null;
  season: AnimeSeason | null;
  seasonYear: number | null;
  format: AnimeFormat | null;
  status: AnimeStatus | null;
  episodes: number | null;
  duration: number | null;
  averageScore: number | null;
  meanScore: number | null;
  popularity: number;
  favourites: number;
  genres: string[];
  isAdult: boolean;
  startDate: AniListDate | null;
  studios: string[];
}

export interface AnimePageInfo {
  currentPage: number;
  lastPage: number;
  hasNextPage: boolean;
  total: number;
  perPage: number;
}

export interface AnimeTmdbMatch {
  mediaType: 'movie' | 'tv';
  tmdbId: number;
}

export interface AnimeFilters {
  sort: AnimeSort;
  format?: AnimeFormat | undefined;
  status?: AnimeStatus | undefined;
  season?: AnimeSeason | undefined;
  year?: number | undefined;
  genre?: string | undefined;
  search?: string | undefined;
}

export interface AnimePageQuery extends AnimeFilters {
  page: number;
  perPage: number;
}

export interface AnimePageResult {
  pageInfo: AnimePageInfo;
  items: AnimeSummary[];
}

export interface AniListRequestOptions {
  cacheKey: string;
  cacheTtlMs?: number | undefined;
  signal?: AbortSignal | undefined;
}
