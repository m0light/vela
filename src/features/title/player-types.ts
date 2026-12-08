import type { NativeStreamRequest } from '@/lib/playback/types';
import { playbackRequestKey } from '@/lib/playback/request';

/** A pinned quality height, or the adaptive ladder. */
export type PlayerQuality = number | 'auto';

export interface QualityLevel {
  index: number;
  height: number | null;
  label: string;
  frameRate: number | null;
  bitrate: number | null;
}

export interface AudioOption {
  index: number;
  label: string;
  lang: string;
}

/** The resolver input plus the resume point the native player should start at. */
export type NativePlaybackRequest = Omit<NativeStreamRequest, 'signal'> & {
  startAtSeconds: number;
};

export interface NativeSeriesEpisode {
  key: string;
  request: NativePlaybackRequest;
  label: string;
  stillPath: string | null;
  number?: number | undefined;
  overview?: string | undefined;
  runtimeMinutes?: number | null | undefined;
  /** True once the saved position passed the same threshold as the title page. */
  watched?: boolean | undefined;
}

export interface NativeSeriesSeason {
  number: number;
  name: string;
  episodeCount: number;
  overview?: string | null | undefined;
}

/** A season of playable episodes handed to the player drawer. */
export interface NativeSeries {
  episodes: NativeSeriesEpisode[];
  /** Every season the show exposes, so the drawer can switch without leaving playback. */
  seasons?: NativeSeriesSeason[] | undefined;
  title?: string | undefined;
  seasonNumber?: number | undefined;
  seasonName?: string | undefined;
  seasonOverview?: string | null | undefined;
}

export function nativeRequestKey(request: NativePlaybackRequest): string {
  return playbackRequestKey(request);
}
