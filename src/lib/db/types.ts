import type { SubtitleCue, SubtitleProviderId } from '@/lib/subtitles/types';
import type { MediaType } from '@/lib/types';

export interface Profile {
  id: number;
  name: string;
  avatar: string;
  isKids: boolean;
  createdAt: string;
}

export interface NewProfile {
  name: string;
  avatar?: string | undefined;
  isKids?: boolean | undefined;
}

export interface ProfilePatch {
  name?: string | undefined;
  avatar?: string | undefined;
  isKids?: boolean | undefined;
}

/** Where a tracked title stands for this profile. */
export const LIBRARY_STATUSES = ['planned', 'watching', 'completed', 'dropped'] as const;
export type LibraryStatus = (typeof LIBRARY_STATUSES)[number];

/** Who last set the status: playback automation or the viewer. */
export const LIBRARY_STATUS_SOURCES = ['auto', 'user'] as const;
export type LibraryStatusSource = (typeof LIBRARY_STATUS_SOURCES)[number];

/**
 * One row per title in the profile's library. It carries both the shelf state
 * and the small metadata snapshot My List needs to render without the network.
 */
export interface LibraryItem {
  profileId: number;
  mediaType: MediaType;
  tmdbId: number;
  title: string;
  posterPath: string | null;
  addedAt: string;
  status: LibraryStatus;
  statusSource: LibraryStatusSource;
  statusChangedAt: string;
}

export interface NewLibraryItem {
  profileId: number;
  mediaType: MediaType;
  tmdbId: number;
  title: string;
  posterPath?: string | null | undefined;
  status?: LibraryStatus | undefined;
  statusSource?: LibraryStatusSource | undefined;
}

export interface LibraryStatusInput {
  profileId: number;
  mediaType: MediaType;
  tmdbId: number;
  /** Required so a status can create the library row when it is missing. */
  title: string;
  posterPath?: string | null | undefined;
  status: LibraryStatus;
  source: LibraryStatusSource;
}

export interface RatingRow {
  profileId: number;
  mediaType: MediaType;
  tmdbId: number;
  value: -1 | 1;
  updatedAt: string;
}

export interface ProgressRow {
  profileId: number;
  mediaType: MediaType;
  tmdbId: number;
  season: number;
  episode: number;
  positionSeconds: number;
  durationSeconds: number;
  updatedAt: string;
}

export interface ProgressInput {
  profileId: number;
  mediaType: MediaType;
  tmdbId: number;
  season: number;
  episode: number;
  positionSeconds: number;
  durationSeconds: number;
}

export interface HistoryRow {
  id: number;
  profileId: number;
  mediaType: MediaType;
  tmdbId: number;
  season: number;
  episode: number;
  sourceId: string;
  watchedAt: string;
}

export interface NewHistoryRow {
  profileId: number;
  mediaType: MediaType;
  tmdbId: number;
  season: number;
  episode: number;
  sourceId: string;
}

export interface MetadataCacheRow {
  key: string;
  value: string;
  expiresAt: number;
}

/**
 * The subtitle file chosen for one video source. `trackId` is null when the
 * viewer deliberately turned subtitles off, which must survive a restart just
 * like a positive choice does.
 */
export interface SubtitlePreference {
  mediaKey: string;
  sourceKey: string;
  trackId: string | null;
  updatedAt: string;
}

/** A constant correction for one subtitle file on one video source. */
export interface SubtitleSyncRow {
  mediaKey: string;
  sourceKey: string;
  trackId: string;
  offsetMs: number;
  updatedAt: string;
}

/**
 * A downloaded subtitle file and its parsed cues. `trackId` is the provider's
 * stable identity, not the short-lived download URL.
 */
export interface CachedSubtitleTrackInput {
  trackId: string;
  provider: SubtitleProviderId;
  /** OpenSubtitles file id, or the Wyzie download URL. */
  sourceId: string;
  language: string;
  label: string;
  release: string | null;
  hearingImpaired: boolean;
  downloadCount: number;
  format: string | null;
  cues: SubtitleCue[];
}

export interface CachedSubtitleTrack extends CachedSubtitleTrackInput {
  updatedAt: string;
}

/** The single persistence boundary used by the whole app. */
export interface Repository {
  profiles: {
    list(): Promise<Profile[]>;
    create(input: NewProfile): Promise<Profile>;
    update(id: number, patch: ProfilePatch): Promise<Profile>;
    remove(id: number): Promise<void>;
  };
  settings: {
    get(key: string): Promise<string | null>;
    getAll(): Promise<Record<string, string>>;
    set(key: string, value: string): Promise<void>;
    setMany(values: Record<string, string>): Promise<void>;
  };
  library: {
    list(profileId: number): Promise<LibraryItem[]>;
    add(item: NewLibraryItem): Promise<LibraryItem>;
    setStatus(input: LibraryStatusInput): Promise<void>;
    remove(profileId: number, mediaType: MediaType, tmdbId: number): Promise<void>;
  };
  ratings: {
    list(profileId: number): Promise<RatingRow[]>;
    get(profileId: number, mediaType: MediaType, tmdbId: number): Promise<RatingRow | null>;
    set(row: Omit<RatingRow, 'updatedAt'>): Promise<void>;
    remove(profileId: number, mediaType: MediaType, tmdbId: number): Promise<void>;
  };
  progress: {
    list(profileId: number): Promise<ProgressRow[]>;
    upsert(input: ProgressInput): Promise<void>;
    remove(
      profileId: number,
      mediaType: MediaType,
      tmdbId: number,
      season: number,
      episode: number,
    ): Promise<void>;
  };
  history: {
    list(profileId: number, limit?: number): Promise<HistoryRow[]>;
    add(row: NewHistoryRow): Promise<void>;
    clear(profileId: number): Promise<void>;
  };
  metadataCache: {
    get(key: string): Promise<string | null>;
    set(key: string, value: string, expiresAt: number): Promise<void>;
    clearAll(): Promise<void>;
  };
  subtitles: {
    getPreference(mediaKey: string, sourceKey: string): Promise<SubtitlePreference | null>;
    /** `trackId: null` records a deliberate "subtitles off" choice. */
    setPreference(mediaKey: string, sourceKey: string, trackId: string | null): Promise<void>;
    listSync(mediaKey: string, sourceKey: string): Promise<SubtitleSyncRow[]>;
    setSync(mediaKey: string, sourceKey: string, trackId: string, offsetMs: number): Promise<void>;
    getCachedTrack(trackId: string): Promise<CachedSubtitleTrack | null>;
    putCachedTrack(track: CachedSubtitleTrackInput): Promise<void>;
  };
}

export function libraryKey(profileId: number, mediaType: MediaType, tmdbId: number): string {
  return `${profileId}:${mediaType}:${tmdbId}`;
}

export function progressKey(
  profileId: number,
  mediaType: MediaType,
  tmdbId: number,
  season: number,
  episode: number,
): string {
  return `${profileId}:${mediaType}:${tmdbId}:${season}:${episode}`;
}
