import type { MediaSummary, MediaType } from '@/lib/types';

/** A title the renderer wants an IMDb rating for. */
export interface ImdbRatingRequest {
  mediaType: MediaType;
  tmdbId: number;
  /** Known upfront on title pages; otherwise the main process maps TMDB → IMDb. */
  imdbId?: string | null;
}

export interface ImdbRatingValue {
  rating: number;
  votes: number;
  imdbId: string | null;
}

/** Keyed by `mediaType:tmdbId`. */
export type ImdbRatingsMap = Record<string, ImdbRatingValue>;

export type ImdbCredentialSource = 'builtin' | 'none';

export interface ImdbStatus {
  configured: boolean;
  source: ImdbCredentialSource;
}

export function imdbKey(mediaType: MediaType, tmdbId: number): string {
  return `${mediaType}:${tmdbId}`;
}

/** Ratings with fewer votes are too noisy to power a minimum-rating filter. */
export const IMDB_MIN_FILTER_VOTES = 1_000;

/** One of IMDb's weekly popularity charts, already mapped to TMDB metadata. */
export interface ImdbChartResult {
  items: MediaSummary[];
  fetchedAt: number | null;
  source: 'imdb' | 'none';
  page: number;
  hasMore: boolean;
}
