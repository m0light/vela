import type { OpenSubtitlesTrack, SubtitleCue, WyzieTrack } from '@/lib/subtitles';

export interface EmbeddedSubtitleTrack {
  id: string;
  source: 'embedded';
  language: string;
  label: string;
  /** Index in `hls.subtitleTracks`; falls back to the text-track index. */
  embeddedIndex: number;
  forced: boolean;
  textTrack: TextTrack | null;
}

/**
 * An embedded track the shell's engine renders; cues arrive through the
 * native cue timeline instead of a DOM TextTrack.
 */
export interface NativeSubtitleTrack {
  id: string;
  source: 'native';
  language: string;
  label: string;
  forced: boolean;
}

/** Tracks that travel with the stream, whether hls.js or the native engine. */
export type InVideoSubtitleTrack = EmbeddedSubtitleTrack | NativeSubtitleTrack;

export interface FeaturedOpenSubtitlesTrack extends OpenSubtitlesTrack {
  id: string;
  source: 'opensubtitles';
}

export interface FeaturedWyzieTrack extends WyzieTrack {
  id: string;
  source: 'wyzie';
}

export type OnlineSubtitleTrack = FeaturedOpenSubtitlesTrack | FeaturedWyzieTrack;

export type SubtitleTrack = InVideoSubtitleTrack | OnlineSubtitleTrack;

export type SubtitleSearchStatus =
  'idle' | 'loading' | 'ready' | 'error' | 'no-key' | 'no-account' | 'unavailable';

/** Result of a one-tap sync or an automatic alignment against a synced track. */
export type SubtitleSyncNotice =
  | { kind: 'synced'; offsetMs: number; cueText: string }
  | { kind: 'aligned'; offsetMs: number; confidence: number }
  | { kind: 'different-cut'; confidence: number }
  | { kind: 'no-line' }
  | { kind: 'no-cues' }
  | { kind: 'rejected' };

export interface SubtitleController {
  embeddedTracks: InVideoSubtitleTrack[];
  onlineTracks: OnlineSubtitleTrack[];
  activeTrack: SubtitleTrack | null;
  /** Parsed cues for the active online track; embedded cues come from its TextTrack. */
  activeCues: SubtitleCue[] | null;
  status: SubtitleSearchStatus;
  searchError: string | null;
  selectError: string | null;
  loadingTrackId: string | null;
  offsetMs: number;
  /** Track ids with a saved, non-zero offset. */
  syncedTrackIds: readonly string[];
  /** Latest sync feedback; cleared automatically after a few seconds. */
  syncNotice: SubtitleSyncNotice | null;
  setOffsetMs: (value: number) => void;
  /** Shifts the offset by `deltaMs`, clamped to the supported window. */
  nudgeOffsetMs: (deltaMs: number) => void;
  /** Snaps the active file to the nearest cue at the current playback time. */
  syncAt: (timeSeconds: number) => void;
  /** Marks the active file as wrong and lets the picker choose the next one. */
  rejectActiveTrack: () => void;
  select: (id: string | null) => Promise<void>;
  retry: () => void;
}
