/** Shared subtitle types used by the renderer, the Electron bridge and tests. */

export type SubtitleMediaType = 'movie' | 'tv';

/**
 * Everything the online providers need to find the right file. `titles` is
 * ordered best first; `season`/`episode` are only set for series.
 */
export interface SubtitleSearchRequest {
  tmdbId: number;
  imdbId: string | null;
  mediaType: SubtitleMediaType;
  titles: readonly string[];
  year: string | null;
  season: number | null;
  episode: number | null;
}

export type SubtitleProviderId = 'opensubtitles' | 'wyzie';

export interface OnlineSubtitleBase {
  provider: SubtitleProviderId;
  language: string;
  label: string;
  release: string | null;
  hearingImpaired: boolean;
  downloadCount: number;
  format: string | null;
}

/** One downloadable file returned by OpenSubtitles. */
export interface OpenSubtitlesTrack extends OnlineSubtitleBase {
  provider: 'opensubtitles';
  fileId: number;
}

/** One downloadable file returned by Wyzie. `url` carries a short-lived token. */
export interface WyzieTrack extends OnlineSubtitleBase {
  provider: 'wyzie';
  url: string;
}

export type OnlineSubtitleTrack = OpenSubtitlesTrack | WyzieTrack;

export type SubtitleDownloadRequest =
  { provider: 'opensubtitles'; fileId: number } | { provider: 'wyzie'; url: string };

export interface SubtitleDownload {
  fileName: string;
  bytes: Uint8Array;
}

export interface SubtitleProviderStatus {
  configured: boolean;
  builtin: boolean;
}

export interface OpenSubtitlesStatus extends SubtitleProviderStatus {
  /** True when a username and password are stored for downloads. */
  account: boolean;
}

export interface SubtitlesStatus {
  openSubtitles: OpenSubtitlesStatus;
  wyzie: SubtitleProviderStatus;
}

export type OpenSubtitlesAccountReason =
  'invalid-account' | 'invalid-key' | 'rate-limited' | 'network' | 'missing-key' | 'unknown';

export type OpenSubtitlesAccountResult =
  { ok: true } | { ok: false; reason: OpenSubtitlesAccountReason };

/** A cue after parsing; times are seconds from the start of the video. */
export interface SubtitleCue {
  start: number;
  end: number;
  text: string;
}
