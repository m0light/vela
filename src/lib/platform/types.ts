import type {
  ImdbChartResult,
  ImdbRatingRequest,
  ImdbRatingsMap,
  ImdbStatus,
} from '@/lib/api/imdb/types';
import type { Repository } from '@/lib/db/types';
import type {
  OnlineSubtitleTrack,
  OpenSubtitlesAccountResult,
  SubtitleDownload,
  SubtitleDownloadRequest,
  SubtitleSearchRequest,
  SubtitlesStatus,
} from '@/lib/subtitles/types';
import type {
  NativePlayerEvent,
  NativePlayerOpenRequest,
} from '@/lib/playback/native-player-types';
import type { PlayerDisplayMode } from '@/lib/playback/display-mode';
import type { MediaSummary, MediaType } from '@/lib/types';

export type PlatformKind = 'electron' | 'web' | 'native';

/** Stable names shared by the Electron bridge and the secret store. */
export type SecretKey =
  | 'TmdbApiKey'
  | 'JellyfinToken'
  | 'OpenSubtitlesApiKey'
  | 'OpenSubtitlesUsername'
  | 'OpenSubtitlesPassword'
  | 'WyzieApiKey';

export interface SecretsAdapter {
  get(key: SecretKey): Promise<string | null>;
  /** Presence-only lookup; the desktop app never returns the value. */
  exists(key: SecretKey): Promise<boolean>;
  set(key: SecretKey, value: string): Promise<void>;
  delete(key: SecretKey): Promise<void>;
}

export type TmdbCredentialSource = 'keychain' | 'builtin' | 'none';

/**
 * Some providers accept media requests only when they look like they came
 * from their own page. The shell can add that referer; when it cannot, the
 * player stays on the embedded iframe.
 */
export interface StreamsAdapter {
  /** `null` clears the override. */
  setReferer(server: string | null): Promise<void>;
}

/**
 * A shell-owned media engine. The Android shell backs this with ExoPlayer and
 * a TextureView under the WebView; the renderer chrome keeps the controls.
 * Desktop and web play through the renderer's `<video>`/hls.js path, so they
 * leave the capability absent.
 */
export interface PlayerAdapter {
  open(request: NativePlayerOpenRequest): Promise<void>;
  close(): Promise<void>;
  play(): Promise<void>;
  pause(): Promise<void>;
  seek(seconds: number): Promise<void>;
  setVolume(volume: number, muted: boolean): Promise<void>;
  setRate(rate: number): Promise<void>;
  /** Pins one video height, or returns the engine to adaptive selection. */
  setQuality(height: number | 'auto'): Promise<void>;
  /** Fit, stretch or crop the video into the player surface. */
  setDisplayMode(mode: PlayerDisplayMode): Promise<void>;
  /** Selects one audio track, or returns to the engine default. */
  setAudio(trackId: string | null): Promise<void>;
  /** Selects one embedded subtitle track, or turns embedded text off. */
  setSubtitle(trackId: string | null): Promise<void>;
  /** Subscribes to position/track/error events; resolves to an unsubscribe function. */
  onEvent(listener: (event: NativePlayerEvent) => void): Promise<() => void>;
}

/** Credential lookups that must be answered by the privileged side. */
export interface MetadataAdapter {
  tmdbStatus(): Promise<{ source: TmdbCredentialSource }>;
  /** Optional official IMDb layer; unavailable in the browser preview. */
  imdbStatus(): Promise<ImdbStatus>;
  imdbRatings(items: ImdbRatingRequest[]): Promise<ImdbRatingsMap>;
  /** IMDb popularity results, 250 per page, mapped to TMDB summaries. */
  imdbChart(mediaType: MediaType, page: number): Promise<ImdbChartResult>;
  /** IMDb title search, mapped back to TMDB summaries. Empty in the browser preview. */
  imdbSearch(query: string, includeAdult: boolean, language: string): Promise<MediaSummary[]>;
  /** IMDb's "More like this" list, mapped back to TMDB. Empty in the browser preview. */
  imdbRelated(imdbId: string, includeAdult: boolean, language: string): Promise<MediaSummary[]>;
}

/**
 * Online subtitle search and download. The desktop shell owns the network
 * calls so provider keys and download URLs stay out of the renderer.
 */
export interface SubtitlesAdapter {
  status(): Promise<SubtitlesStatus>;
  search(request: SubtitleSearchRequest): Promise<OnlineSubtitleTrack[]>;
  download(request: SubtitleDownloadRequest): Promise<SubtitleDownload>;
  /** Checks a username/password pair and the stored OpenSubtitles API key. */
  validateAccount(username: string, password: string): Promise<OpenSubtitlesAccountResult>;
  /** Validates a Wyzie key with a small search request. */
  validateWyzieKey(key: string): Promise<boolean>;
}

export interface Platform {
  kind: PlatformKind;
  secrets: SecretsAdapter;
  metadata: MetadataAdapter;
  db: Repository;
  /** Present only in shells that can authenticate native media requests. */
  streams?: StreamsAdapter;
  /** Present only in shells that own a native media engine (mobile). */
  player?: PlayerAdapter;
  /** Present only in shells that can reach OpenSubtitles. */
  subtitles?: SubtitlesAdapter;
  openExternal(url: string): Promise<void>;
  /** Data directory, shown read-only in Settings. */
  dataDir(): Promise<string>;
  /** Desktop shells own the window, so app fullscreen is theirs to toggle. */
  setFullscreen?(next: boolean): Promise<void>;
  /** Mobile shells can lock the activity to a rotation for the player. */
  setOrientation?(orientation: OrientationRequest): Promise<void>;
  /** Returns the available version, or null when the app is current. */
  checkUpdate?(): Promise<string | null>;
}

/** `auto` releases the lock and lets the system follow the device. */
export type OrientationRequest = 'portrait' | 'landscape' | 'auto';
