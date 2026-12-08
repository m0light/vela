import type { NativeStreamRequest } from './types';

/** A resolver input without the per-attempt abort signal. */
export type PlaybackRequest = Omit<NativeStreamRequest, 'signal'>;

export type PlaybackKind = 'movie' | 'tv' | 'anime';

export function playbackKind(request: Pick<PlaybackRequest, 'anime' | 'mediaType'>): PlaybackKind {
  return request.anime === true ? 'anime' : request.mediaType;
}

/** An anime series only exists on the anime-first providers; a film does not. */
export function isAnimeSeries(request: Pick<PlaybackRequest, 'anime' | 'mediaType'>): boolean {
  return playbackKind(request) === 'anime' && request.mediaType === 'tv';
}

/** Stable identity for one episode or film, independent of the attempt. */
export function playbackRequestKey(request: PlaybackRequest): string {
  return JSON.stringify([
    request.tmdbId,
    request.mediaType,
    request.season ?? 0,
    request.episode ?? 0,
    request.titles,
    request.year ?? '',
    request.imdbId ?? '',
  ]);
}
