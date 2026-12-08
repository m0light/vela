import type { ProgressRow } from '@/lib/db/types';
import type { Episode, MediaDetail, SeasonSummary } from '@/lib/types';
import { isComplete, resumeAt } from '@/lib/playback/progress';
import { absoluteEpisodeNumber, visibleSeasons } from './seasons';
import {
  nativeRequestKey,
  type NativePlaybackRequest,
  type NativeSeries,
  type NativeSeriesEpisode,
} from './player-types';

function titlesFor(show: { title: string; originalTitle?: string | null }): string[] {
  return [
    ...new Set(
      [show.title, show.originalTitle].filter((value): value is string => Boolean(value?.trim())),
    ),
  ];
}

/**
 * Japanese animation, from TMDB metadata rather than the title text: a Japanese
 * localisation of a Western show must not make it anime, and a kanji-only anime
 * title has no kana to detect.
 */
const ANIMATION_GENRE = 16;

function isAnime(detail: MediaDetail): boolean {
  return (
    detail.originalLanguage === 'ja' && detail.genres.some((genre) => genre.id === ANIMATION_GENRE)
  );
}

/** Builds the resolver input for one episode, including its resume point. */
export function episodeRequest(
  show: MediaDetail,
  episode: Episode,
  progress: ProgressRow | undefined,
): NativePlaybackRequest {
  const season = show.seasons?.find((item) => item.seasonNumber === episode.seasonNumber);
  return {
    tmdbId: show.id,
    mediaType: 'tv',
    season: episode.seasonNumber,
    episode: episode.episodeNumber,
    seasonTitle: season?.name,
    absoluteEpisode: absoluteEpisodeNumber(
      show.seasons,
      episode.seasonNumber,
      episode.episodeNumber,
    ),
    titles: titlesFor(show),
    anime: isAnime(show),
    year: show.year,
    imdbId: show.imdbId,
    runtimeMinutes: episode.runtime,
    startAtSeconds: progress ? resumeAt(progress, progress.durationSeconds) : 0,
  };
}

/**
 * Turns a TMDB episode list into drawer cards, reusing an existing request as
 * the template. Used when the player swaps to a season the title page did not
 * load itself.
 */
export function buildSeasonEpisodes({
  request,
  episodes,
  progress,
  seasons,
}: {
  request: NativePlaybackRequest;
  episodes: readonly Episode[];
  progress: ReadonlyMap<number, ProgressRow>;
  seasons?: readonly { seasonNumber: number; episodeCount: number }[] | undefined;
}): NativeSeriesEpisode[] {
  return episodes.map((episode) => {
    const row = progress.get(episode.episodeNumber);
    const nextRequest: NativePlaybackRequest = {
      ...request,
      season: episode.seasonNumber,
      episode: episode.episodeNumber,
      absoluteEpisode: absoluteEpisodeNumber(seasons, episode.seasonNumber, episode.episodeNumber),
      runtimeMinutes: episode.runtime,
      startAtSeconds: row ? resumeAt(row, row.durationSeconds) : 0,
    };
    return {
      key: nativeRequestKey(nextRequest),
      request: nextRequest,
      label: `${episode.episodeNumber}. ${episode.name}`,
      stillPath: episode.stillPath,
      number: episode.episodeNumber,
      overview: episode.overview,
      runtimeMinutes: episode.runtime,
      watched: row ? isComplete(row.positionSeconds, row.durationSeconds) : false,
    };
  });
}

/**
 * Packs a season of episodes into the shape the player drawer consumes.
 *
 * Both the hero and the episode list build this, so pressing either Play button
 * opens the same drawer and the current episode is highlighted consistently.
 * The season list travels with it so the drawer can switch seasons in place.
 */
export function buildNativeSeries({
  detail,
  episodes,
  season,
  progress,
}: {
  detail: MediaDetail;
  episodes: readonly Episode[];
  season: SeasonSummary | null | undefined;
  progress: ReadonlyMap<number, ProgressRow>;
}): NativeSeries {
  const template: NativePlaybackRequest = {
    tmdbId: detail.id,
    mediaType: 'tv',
    titles: titlesFor(detail),
    anime: isAnime(detail),
    year: detail.year,
    imdbId: detail.imdbId,
    season: season?.seasonNumber ?? 1,
    episode: 1,
    seasonTitle: season?.name,
    absoluteEpisode: absoluteEpisodeNumber(detail.seasons, season?.seasonNumber ?? 1, 1),
    runtimeMinutes: null,
    startAtSeconds: 0,
  };

  return {
    episodes: buildSeasonEpisodes({
      request: template,
      episodes,
      progress,
      seasons: detail.seasons,
    }),
    seasons: visibleSeasons(detail.seasons).map((item) => ({
      number: item.seasonNumber,
      name: item.name,
      episodeCount: item.episodeCount,
      overview: item.overview,
    })),
    title: detail.title,
    seasonNumber: season?.seasonNumber,
    seasonName: season?.name,
    seasonOverview: season?.overview,
  };
}
