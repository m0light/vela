/** Raw TMDB wire shapes (snake_case). No component may import these. */
export interface TmdbMediaItem {
  id?: number;
  media_type?: string;
  adult?: boolean;
  /** TMDB marks some live-action erotic titles as softcore instead of adult. */
  softcore?: boolean;
  title?: string | null;
  name?: string | null;
  original_title?: string | null;
  original_name?: string | null;
  overview?: string | null;
  poster_path?: string | null;
  backdrop_path?: string | null;
  release_date?: string | null;
  first_air_date?: string | null;
  vote_average?: number;
  vote_count?: number;
  genre_ids?: number[];
  popularity?: number;
  original_language?: string | null;
}

export interface TmdbGenre {
  id: number;
  name: string;
}

export interface TmdbCastMember {
  id: number;
  name: string;
  character?: string | null;
  profile_path?: string | null;
  order?: number;
  roles?: { character?: string | null; episode_count?: number }[];
}

export interface TmdbVideo {
  id: string;
  key: string;
  site?: string;
  type?: string;
  official?: boolean;
  lang?: string;
  language?: string;
}

export interface TmdbSeason {
  id: number;
  season_number: number;
  name?: string;
  overview?: string | null;
  air_date?: string | null;
  poster_path?: string | null;
  episode_count?: number;
}

export interface TmdbEpisode {
  id: number;
  season_number?: number;
  episode_number: number;
  name?: string;
  overview?: string | null;
  air_date?: string | null;
  runtime?: number | null;
  still_path?: string | null;
  vote_average?: number;
}

export interface TmdbDetail extends TmdbMediaItem {
  tagline?: string | null;
  runtime?: number | null;
  status?: string;
  genres?: TmdbGenre[];
  homepage?: string | null;
  original_language?: string | null;
  belongs_to_collection?: { id?: number; name?: string } | null;
  external_ids?: { imdb_id?: string | null };
  number_of_seasons?: number;
  number_of_episodes?: number;
  seasons?: TmdbSeason[];
  credits?: { cast?: TmdbCastMember[] };
  aggregate_credits?: { cast?: TmdbCastMember[] };
  videos?: { results?: TmdbVideo[] };
  recommendations?: { results?: TmdbMediaItem[] };
  similar?: { results?: TmdbMediaItem[] };
  release_dates?: {
    results?: {
      iso_3166_1?: string;
      release_dates?: { certification?: string | null }[];
    }[];
  };
  content_ratings?: {
    results?: { iso_3166_1?: string; rating?: string | null }[];
  };
}

export interface TmdbSeasonResponse extends TmdbSeason {
  episodes?: TmdbEpisode[];
}

export interface TmdbCollection {
  id?: number;
  name?: string;
  overview?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  parts?: TmdbMediaItem[];
}

export interface TmdbProvider {
  logo_path?: string | null;
  provider_id: number;
  provider_name: string;
  display_priority?: number;
}

export interface TmdbWatchProviderCountry {
  link?: string | null;
  flatrate?: TmdbProvider[];
  free?: TmdbProvider[];
  ads?: TmdbProvider[];
  rent?: TmdbProvider[];
  buy?: TmdbProvider[];
}

export interface TmdbWatchProviders {
  results?: Record<string, TmdbWatchProviderCountry | undefined>;
}

/** Alias kept separate so mappers never import a generic "watch" shape by accident. */
export type TmdbAvailabilityInput = TmdbWatchProviders;

export interface TmdbPaged<T> {
  page?: number;
  results?: T[];
  total_pages?: number;
  total_results?: number;
}

export interface TmdbPerson {
  id: number;
  name?: string;
  known_for_department?: string;
  profile_path?: string | null;
  popularity?: number;
  biography?: string | null;
  birthday?: string | null;
  place_of_birth?: string | null;
  known_for?: TmdbMediaItem[];
}

export interface TmdbPersonDetail extends TmdbPerson {
  combined_credits?: { cast?: (TmdbMediaItem & { character?: string | null })[] };
}
