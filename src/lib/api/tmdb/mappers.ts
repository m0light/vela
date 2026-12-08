import { isSafeExternalUrl } from '@/lib/utils/url';
import type {
  Availability,
  AvailabilityOffer,
  CastMember,
  Episode,
  MediaCollection,
  MediaDetail,
  MediaSummary,
  MediaType,
  OfferType,
  PersonDetail,
  SeasonSummary,
  Video,
} from '@/lib/types';
import type {
  TmdbAvailabilityInput,
  TmdbCastMember,
  TmdbCollection,
  TmdbDetail,
  TmdbEpisode,
  TmdbMediaItem,
  TmdbPaged,
  TmdbPersonDetail,
  TmdbProvider,
  TmdbSeason,
  TmdbVideo,
} from './types';

function firstText(...values: (string | null | undefined)[]): string | null {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value;
  }
  return null;
}

function yearFrom(date: string | null | undefined): string | null {
  return date && /^\d{4}/.test(date) ? date.slice(0, 4) : null;
}

export interface MapOptions {
  /** Include animated titles TMDB marks as adult when the user has opted in. */
  includeAdult?: boolean;
  /** Hide live-action adult/softcore titles even when adult metadata is enabled. */
  filterExplicit?: boolean;
}

function isAnimated(raw: TmdbMediaItem): boolean {
  if (raw.genre_ids?.includes(16)) return true;
  const genres = (raw as { genres?: { id?: number }[] }).genres;
  return Array.isArray(genres) && genres.some((genre) => genre.id === 16);
}

export function mediaTypeFrom(raw: TmdbMediaItem, fallback: MediaType): MediaType {
  return raw.media_type === 'tv' || fallback === 'tv' ? 'tv' : 'movie';
}

/** Returns null for disallowed adult, id-less or untitled items so the UI never shows junk. */
export function mapMediaSummary(
  raw: TmdbMediaItem,
  mediaType: MediaType,
  options: MapOptions = {},
): MediaSummary | null {
  if (typeof raw.id !== 'number') return null;
  if (
    options.filterExplicit === true &&
    !isAnimated(raw) &&
    (raw.adult === true || raw.softcore === true)
  ) {
    return null;
  }
  if (raw.adult === true && options.includeAdult !== true) return null;
  const title = firstText(raw.title, raw.name, raw.original_title, raw.original_name);
  if (!title) return null;
  return {
    id: raw.id,
    mediaType,
    title,
    overview: raw.overview ?? '',
    posterPath: raw.poster_path ?? null,
    backdropPath: raw.backdrop_path ?? null,
    year: yearFrom(raw.release_date ?? raw.first_air_date),
    voteAverage: raw.vote_average ?? 0,
    voteCount: raw.vote_count ?? 0,
    genreIds: raw.genre_ids ?? [],
    popularity: raw.popularity ?? 0,
    adult: raw.adult === true,
    originalLanguage: raw.original_language ?? null,
  };
}

export function mapPaged(
  page: TmdbPaged<TmdbMediaItem> | null | undefined,
  mediaType: MediaType,
  options: MapOptions = {},
): MediaSummary[] {
  // Lists, search and recommendations never surface live-action porn. A title
  // page opened directly still maps, so existing history rows stay usable.
  const filtered: MapOptions = { filterExplicit: true, ...options };
  return (page?.results ?? [])
    .map((item) => mapMediaSummary(item, mediaTypeFrom(item, mediaType), filtered))
    .filter((item): item is MediaSummary => item !== null);
}

export function mapVideo(raw: TmdbVideo): Video | null {
  if (!raw.key || !raw.site) return null;
  return {
    id: raw.id ?? raw.key,
    key: raw.key,
    site: raw.site,
    type: raw.type ?? '',
    official: raw.official ?? false,
    language: raw.lang ?? raw.language ?? '',
  };
}

/** Official YouTube trailer → YouTube trailer → YouTube teaser → null. */
export function selectTrailer(videos: Video[]): Video | null {
  const youtube = videos.filter((v) => v.site === 'YouTube');
  const trailers = youtube.filter((v) => v.type === 'Trailer');
  return (
    trailers.find((v) => v.official) ??
    trailers[0] ??
    youtube.find((v) => v.type === 'Teaser') ??
    null
  );
}

export function mapCastMember(raw: TmdbCastMember): CastMember | null {
  if (!raw || typeof raw.id !== 'number' || (raw.order ?? 0) >= 30) return null;
  const character = firstText(raw.character, raw.roles?.[0]?.character) ?? '';
  return {
    id: raw.id,
    name: raw.name ?? '',
    character,
    profilePath: raw.profile_path ?? null,
    order: raw.order ?? 0,
  };
}

export function mapSeason(raw: TmdbSeason): SeasonSummary {
  return {
    id: raw.id,
    seasonNumber: raw.season_number,
    name: raw.name ?? `Season ${raw.season_number}`,
    overview: raw.overview ?? '',
    airDate: raw.air_date ?? null,
    posterPath: raw.poster_path ?? null,
    episodeCount: raw.episode_count ?? 0,
  };
}

export function mapEpisode(raw: TmdbEpisode): Episode {
  const episodeNumber = typeof raw.episode_number === 'number' ? raw.episode_number : 0;
  return {
    id: raw.id,
    seasonNumber: raw.season_number ?? 0,
    episodeNumber,
    name: raw.name ?? `Episode ${episodeNumber}`,
    overview: raw.overview ?? '',
    airDate: raw.air_date ?? null,
    runtime: typeof raw.runtime === 'number' ? raw.runtime : null,
    stillPath: raw.still_path ?? null,
    voteAverage: raw.vote_average ?? 0,
  };
}

export function mapDetail(
  raw: TmdbDetail,
  mediaType: MediaType,
  country?: string,
  options: MapOptions = {},
): MediaDetail | null {
  const summary = mapMediaSummary(raw, mediaType, options);
  if (!summary) return null;

  const castSource =
    (mediaType === 'tv' ? raw.aggregate_credits?.cast : undefined) ?? raw.credits?.cast ?? [];

  const detail: MediaDetail = {
    ...summary,
    tagline: typeof raw.tagline === 'string' ? raw.tagline : null,
    runtime: typeof raw.runtime === 'number' ? raw.runtime : null,
    status: raw.status ?? '',
    genres: (raw.genres ?? []).map((genre) => ({ id: genre.id, name: genre.name ?? '' })),
    cast: castSource.map(mapCastMember).filter((member): member is CastMember => member !== null),
    videos: (raw.videos?.results ?? [])
      .map(mapVideo)
      .filter((video): video is Video => video !== null),
    recommendations: mapPaged(raw.recommendations, mediaType, options),
    similar: mapPaged(raw.similar, mediaType, options),
    imdbId: raw.external_ids?.imdb_id ?? null,
    originalTitle: firstText(raw.original_title, raw.original_name),
    homepage: raw.homepage ?? null,
    originalLanguage: raw.original_language ?? null,
    collection:
      raw.belongs_to_collection &&
      typeof raw.belongs_to_collection.id === 'number' &&
      typeof raw.belongs_to_collection.name === 'string'
        ? { id: raw.belongs_to_collection.id, name: raw.belongs_to_collection.name }
        : null,
  };

  if (country) detail.certification = certificationFor(raw, mediaType, country);

  if (typeof raw.number_of_seasons === 'number') detail.numberOfSeasons = raw.number_of_seasons;
  if (typeof raw.number_of_episodes === 'number') detail.numberOfEpisodes = raw.number_of_episodes;
  if (raw.seasons) detail.seasons = raw.seasons.map(mapSeason);
  return detail;
}

/** Franchise page: TMDB returns every part in release order. */
export function mapCollection(
  raw: TmdbCollection,
  options: MapOptions = {},
): MediaCollection | null {
  if (typeof raw.id !== 'number' || !raw.name) return null;
  return {
    id: raw.id,
    name: raw.name,
    overview: raw.overview ?? '',
    posterPath: raw.poster_path ?? null,
    backdropPath: raw.backdrop_path ?? null,
    items: mapPaged({ results: raw.parts ?? [] }, 'movie', options),
  };
}

/** Movies use release_dates (country + certification); shows use content_ratings. */
function certificationFor(raw: TmdbDetail, mediaType: MediaType, country: string): string | null {
  if (mediaType === 'tv') {
    const region = raw.content_ratings?.results?.find((entry) => entry.iso_3166_1 === country);
    const rating = region?.rating?.trim();
    return rating ? rating : null;
  }
  const region = raw.release_dates?.results?.find((entry) => entry.iso_3166_1 === country);
  const rating = region?.release_dates
    ?.map((entry) => entry.certification?.trim())
    .find((value) => Boolean(value));
  return rating ?? null;
}

export function mapAvailability(raw: TmdbAvailabilityInput, country: string): Availability {
  const region = raw.results?.[country];
  const offers: AvailabilityOffer[] = [];
  const groups: [OfferType, TmdbProvider[] | undefined][] = [
    ['free', region?.free],
    ['ads', region?.ads],
    ['flatrate', region?.flatrate],
    ['rent', region?.rent],
    ['buy', region?.buy],
  ];

  for (const [type, providers] of groups) {
    for (const provider of providers ?? []) {
      if (!provider || typeof provider.provider_id !== 'number') continue;
      offers.push({
        providerId: provider.provider_id,
        providerName: provider.provider_name ?? '',
        logoPath: provider.logo_path ?? null,
        type,
      });
    }
  }

  const link = region?.link ?? null;
  return {
    country,
    link: link && isSafeExternalUrl(link) ? link : null,
    offers,
    updatedAt: Date.now(),
  };
}

export function mapPersonDetail(raw: TmdbPersonDetail): PersonDetail {
  const credits = (raw.combined_credits?.cast ?? [])
    .filter((item) => item.media_type === 'movie' || item.media_type === 'tv')
    .sort((a, b) => (b.popularity ?? 0) - (a.popularity ?? 0));

  // One actor can hold several character credits on the same show ("The
  // Simpsons" lists dozens), so the combined credits repeat titles. Keep the
  // most popular appearance of each title for the Known for shelf.
  const seen = new Set<string>();
  const knownFor = mapPaged({ results: credits.slice(0, 60) }, 'movie')
    .filter((item) => {
      const key = `${item.mediaType}:${item.id}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 20);

  return {
    id: raw.id,
    name: raw.name ?? '',
    profilePath: raw.profile_path ?? null,
    knownForDepartment: raw.known_for_department ?? '',
    biography: raw.biography ?? '',
    birthday: raw.birthday ?? null,
    placeOfBirth: raw.place_of_birth ?? null,
    knownFor,
  };
}
