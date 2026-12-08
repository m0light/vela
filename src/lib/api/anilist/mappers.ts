import type { MediaSummary } from '@/lib/types';
import type { AnimeSummary, AnimeTmdbMatch, AniListMedia } from './types';

/** Raw AniList media → the normalized shape the anime UI uses. */
export function mapAnime(raw: AniListMedia): AnimeSummary {
  return {
    id: raw.id,
    idMal: raw.idMal,
    title: raw.title,
    description: raw.description,
    coverImage: raw.coverImage,
    bannerImage: raw.bannerImage,
    season: raw.season,
    seasonYear: raw.seasonYear,
    format: raw.format,
    status: raw.status,
    episodes: raw.episodes,
    duration: raw.duration,
    averageScore: raw.averageScore,
    meanScore: raw.meanScore,
    popularity: raw.popularity ?? 0,
    favourites: raw.favourites ?? 0,
    genres: raw.genres ?? [],
    isAdult: raw.isAdult === true,
    startDate: raw.startDate,
    studios: (raw.studios?.nodes ?? []).map((node) => node.name).filter(Boolean),
  };
}

/** English → romaji → native → a stable id label; never an empty string. */
export function animeDisplayTitle(anime: Pick<AnimeSummary, 'id' | 'title'>): string {
  const title =
    anime.title.english?.trim() || anime.title.romaji?.trim() || anime.title.native?.trim() || '';
  return title || `Anime #${anime.id}`;
}

const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&quot;': '"',
  '&#39;': "'",
  '&lt;': '<',
  '&gt;': '>',
  '&nbsp;': ' ',
};

/** AniList descriptions are lightly formatted HTML even with asHtml false. */
export function stripAniListHtml(value: string | null | undefined): string {
  if (!value) return '';
  return value
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(?:amp|quot|#39|lt|gt|nbsp);/g, (entity) => ENTITIES[entity] ?? entity)
    .replace(/\s+/g, ' ')
    .trim();
}

/** A mapped anime as the shared MediaSummary the rest of the app renders. */
export function toMediaSummary(anime: AnimeSummary, match: AnimeTmdbMatch): MediaSummary {
  return {
    id: match.tmdbId,
    mediaType: match.mediaType,
    title: animeDisplayTitle(anime),
    overview: stripAniListHtml(anime.description),
    posterPath: anime.coverImage.extraLarge ?? anime.coverImage.large,
    backdropPath: anime.bannerImage,
    year: anime.seasonYear === null ? null : String(anime.seasonYear),
    voteAverage: (anime.averageScore ?? 0) / 10,
    voteCount: 0,
    genreIds: [],
    popularity: anime.popularity,
    adult: false,
    anilistId: anime.id,
    anilistScore: anime.averageScore,
    animeFormat: anime.format,
  };
}
