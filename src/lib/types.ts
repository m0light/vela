import type { AnimeFormat } from '@/lib/api/anilist/types';

export type MediaType = 'movie' | 'tv';

export interface Genre {
  id: number;
  name: string;
}

export interface MediaSummary {
  id: number;
  mediaType: MediaType;
  title: string;
  overview: string;
  posterPath: string | null;
  backdropPath: string | null;
  year: string | null;
  voteAverage: number;
  voteCount: number;
  genreIds: number[];
  popularity: number;
  adult: boolean;
  /** True for bundled demo metadata. Sample ids are never sent to TMDB. */
  isSample?: boolean;
  /** Real IMDb rating, when the optional IMDb layer is configured and has data. */
  imdbRating?: number | null;
  /** IMDb vote count paired with `imdbRating`. */
  imdbVoteCount?: number | null;
  /** Current IMDb MovieMeter/TVMeter rank, when the title comes from a chart. */
  imdbRank?: number | null;
  /** IMDb id when the source already knows it (charts, title details). */
  imdbId?: string | null;
  /** Full release/first-air date when the source has one. */
  releaseDate?: string | null;
  /** Runtime in minutes when the source has one. */
  runtimeMinutes?: number | null;
  /** Original language code, used to rank related titles. */
  originalLanguage?: string | null;
  /** AniList id when the card came from the anime section. */
  anilistId?: number | undefined;
  /** AniList 0–100 average score. */
  anilistScore?: number | null | undefined;
  /** AniList format label (TV, MOVIE, OVA, ONA, SPECIAL, …). */
  animeFormat?: AnimeFormat | null | undefined;
}

export interface PersonSummary {
  id: number;
  name: string;
  profilePath: string | null;
  knownForDepartment: string;
}

export interface PersonDetail extends PersonSummary {
  biography: string;
  birthday: string | null;
  placeOfBirth: string | null;
  knownFor: MediaSummary[];
}

/** Filters accepted by the discover endpoint. All are optional. */
export interface DiscoverQuery {
  /** A single genre, used by genre routes and older links. */
  genre?: number;
  /** Multiple genres for the browse refine bar. */
  genres?: number[];
  /** `any` widens the genre list (OR); `all` requires every genre (AND). */
  genreMatch?: 'any' | 'all';
  excludeGenres?: number[];
  year?: number;
  /** Inclusive release/first-air year range, used for decade filters. */
  yearFrom?: number;
  yearTo?: number;
  rating?: number;
  minVotes?: number;
  runtimeMin?: number;
  runtimeMax?: number;
  language?: string;
  /** ISO 3166-1 origin country for the production country filter. */
  country?: string;
  /** TMDB watch provider ids, region-scoped by the request. */
  providers?: number[];
  /** TMDB TV status: 0 returning, 3 ended, … */
  status?: number;
  /** TMDB TV type: 2 miniseries, 4 scripted, … */
  seriesType?: number;
  network?: number;
  sort?: string;
}

/** A streaming service offered by TMDB's watch-provider list for a region. */
export interface WatchProviderOption {
  id: number;
  name: string;
}

export interface CastMember {
  id: number;
  name: string;
  character: string;
  profilePath: string | null;
  order: number;
}

export interface Video {
  id: string;
  key: string;
  site: 'YouTube' | string;
  type: 'Trailer' | 'Teaser' | 'Clip' | string;
  official: boolean;
  language: string;
}

export interface SeasonSummary {
  id: number;
  seasonNumber: number;
  name: string;
  overview: string;
  airDate: string | null;
  posterPath: string | null;
  episodeCount: number;
}

export interface Episode {
  id: number;
  seasonNumber: number;
  episodeNumber: number;
  name: string;
  overview: string;
  airDate: string | null;
  runtime: number | null;
  stillPath: string | null;
  voteAverage: number;
}

export interface MediaDetail extends MediaSummary {
  tagline: string | null;
  runtime: number | null;
  status: string;
  genres: Genre[];
  /** Franchise the film belongs to, when TMDB knows one. */
  collection?: { id: number; name: string } | null;
  numberOfSeasons?: number;
  numberOfEpisodes?: number;
  seasons?: SeasonSummary[];
  cast: CastMember[];
  videos: Video[];
  recommendations: MediaSummary[];
  similar: MediaSummary[];
  imdbId: string | null;
  /** Untranslated title, used when a provider indexes the original release. */
  originalTitle: string | null;
  homepage: string | null;
  /** Age rating for the active country, when TMDB publishes one. */
  certification?: string | null;
  /** Original spoken language, used for audio and language hints. */
  originalLanguage?: string | null;
}

export type OfferType = 'flatrate' | 'free' | 'ads' | 'rent' | 'buy';

/** A franchise page: every film TMDB lists under one collection. */
export interface MediaCollection {
  id: number;
  name: string;
  overview: string;
  posterPath: string | null;
  backdropPath: string | null;
  items: MediaSummary[];
}

export interface AvailabilityOffer {
  providerId: number;
  providerName: string;
  logoPath: string | null;
  type: OfferType;
  price?: number;
  currency?: string;
  url?: string;
}

export interface Availability {
  country: string;
  link: string | null;
  offers: AvailabilityOffer[];
  updatedAt: number;
}

export type PlaybackKind = 'hls' | 'mp4' | 'external';

export interface PlayableItem {
  mediaType: MediaType;
  tmdbId: number | null;
  title: string;
  season?: number;
  episode?: number;
  sourceRef?: {
    source: 'archive' | 'jellyfin' | 'local';
    id: string;
  };
}

export interface PlaybackDescriptor {
  kind: PlaybackKind;
  url: string;
  title: string;
  poster?: string;
  startAtSeconds?: number;
  externalLabel?: string;
}

export interface PlaybackSource {
  id: string;
  label: string;
  canPlay(item: PlayableItem): boolean;
  resolve(item: PlayableItem): Promise<PlaybackDescriptor | null>;
}
