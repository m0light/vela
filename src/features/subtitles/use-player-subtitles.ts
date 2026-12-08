import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppError, normalizeCmdError } from '@/lib/errors';
import { usePlatform } from '@/lib/platform/provider';
import {
  alignSubtitleCues,
  clampSubtitleOffsetMs,
  parseSubtitleBytesAsync,
  rankOnlineTracks,
  type SubtitleCue,
  type SubtitleProviderId,
  type SubtitleSearchRequest,
} from '@/lib/subtitles';
import { subtitleDownloadErrorMessage, subtitleSearchErrorMessage } from './errors';
import {
  chooseAutoSubtitleTrack,
  fromCachedTrack,
  toCachedTrackInput,
  toOnlineTrack,
} from './selection';
import type {
  EmbeddedSubtitleTrack,
  InVideoSubtitleTrack,
  NativeSubtitleTrack,
  OnlineSubtitleTrack,
  SubtitleController,
  SubtitleSearchStatus,
  SubtitleSyncNotice,
  SubtitleTrack,
} from './types';

const MAX_CACHED_FILES = 24;
/** A slider can fire dozens of changes per second; persist after the hand stops. */
const SYNC_WRITE_DELAY_MS = 250;
const EMPTY_PROVIDERS: readonly SubtitleProviderId[] = [];
const EMPTY_PROVIDER_IDS: readonly string[] = [];
const EMPTY_NATIVE_TRACKS: readonly NativeSubtitleTrack[] = [];
const EMPTY_TRACKS: readonly OnlineSubtitleTrack[] = [];
const EMPTY_OFFSETS: ReadonlyMap<string, number> = new Map();

interface OnlineState {
  mediaKey: string;
  status: SubtitleSearchStatus;
  tracks: OnlineSubtitleTrack[];
  error: string | null;
}

interface SelectionState {
  scopeKey: string;
  id: string | null;
}

interface PreferenceState {
  scopeKey: string;
  status: 'loading' | 'ready';
  trackId: string | null;
  /** True when a row exists; distinguishes "off" from "never chosen". */
  explicit: boolean;
}

interface LoadingState {
  scopeKey: string;
  trackId: string;
}

interface SelectErrorState {
  scopeKey: string;
  message: string;
}

interface BlockedProvidersState {
  scopeKey: string;
  providers: SubtitleProviderId[];
}

interface FailedTracksState {
  scopeKey: string;
  ids: string[];
}

interface ScopedTracks {
  scopeKey: string;
  tracks: OnlineSubtitleTrack[];
}

interface ScopedOffsets {
  scopeKey: string;
  offsets: Map<string, number>;
}

interface PendingSync {
  scopeKey: string;
  mediaKey: string;
  sourceKey: string;
  trackId: string;
  offsetMs: number;
}

const PROVIDER_WIDE_ERRORS = new Set([
  'invalid_key',
  'missing_subtitle_key',
  'missing_subtitle_account',
  'invalid_subtitle_account',
  'subtitle_quota_exceeded',
  'rate_limited',
  'network',
  'unavailable',
]);

export function subtitleMediaKey(media: SubtitleSearchRequest | null): string {
  if (!media) return '';
  return [
    media.tmdbId,
    media.mediaType,
    media.season ?? '',
    media.episode ?? '',
    media.imdbId ?? '',
  ].join('|');
}

function onlineDownloadRequest(track: OnlineSubtitleTrack) {
  return track.source === 'opensubtitles'
    ? ({ provider: 'opensubtitles', fileId: track.fileId } as const)
    : ({ provider: 'wyzie', url: track.url } as const);
}

/**
 * Owns subtitle selection, online search/download state, the cue cache and the
 * persisted sync profile. A profile is keyed by the title, the video source
 * (provider lane) and the subtitle file: the same episode can have a different
 * intro on another lane, and a different file can need a different offset.
 */
export function usePlayerSubtitles({
  media,
  embeddedTracks,
  nativeTracks = EMPTY_NATIVE_TRACKS,
  sourceKey = '',
}: {
  media: SubtitleSearchRequest | null;
  embeddedTracks: EmbeddedSubtitleTrack[];
  /** Embedded tracks rendered by the shell's engine, if any. */
  nativeTracks?: readonly NativeSubtitleTrack[] | undefined;
  /** Stable identity for the video source, when the shell knows it. */
  sourceKey?: string | undefined;
}): SubtitleController {
  const platform = usePlatform();
  const mediaKey = subtitleMediaKey(media);
  const normalizedSourceKey = sourceKey.trim() || 'default';
  const scopeKey = `${mediaKey}|${normalizedSourceKey}`;

  const mediaRef = useRef(media);
  const mediaKeyRef = useRef(mediaKey);
  const sourceKeyRef = useRef(normalizedSourceKey);
  const scopeKeyRef = useRef(scopeKey);
  const mountedRef = useRef(true);
  const manualRef = useRef<string | null>(null);
  const selectionRef = useRef<SelectionState>({ scopeKey: '', id: null });
  const activeTrackRef = useRef<SubtitleTrack | null>(null);
  const cuesRef = useRef(new Map<string, SubtitleCue[]>());
  const inFlightRef = useRef(new Map<string, Promise<SubtitleCue[]>>());
  const pinnedRef = useRef<{ scopeKey: string; trackId: string } | null>(null);
  const pendingSyncRef = useRef<PendingSync | null>(null);
  const syncTimerRef = useRef<number | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const pinNextRef = useRef(false);

  const [online, setOnline] = useState<OnlineState>({
    mediaKey: '',
    status: 'idle',
    tracks: [],
    error: null,
  });
  const [selection, setSelection] = useState<SelectionState>({ scopeKey: '', id: null });
  const [manualFor, setManualFor] = useState<string | null>(null);
  const [preference, setPreference] = useState<PreferenceState>({
    scopeKey: '',
    status: 'loading',
    trackId: null,
    explicit: false,
  });
  const [cachedTracks, setCachedTracks] = useState<ScopedTracks>({
    scopeKey: '',
    tracks: [],
  });
  const [syncOffsets, setSyncOffsets] = useState<ScopedOffsets>({
    scopeKey: '',
    offsets: new Map(),
  });
  const [blockedProviders, setBlockedProviders] = useState<BlockedProvidersState>({
    scopeKey: '',
    providers: [],
  });
  const [failedTracks, setFailedTracks] = useState<FailedTracksState>({
    scopeKey: '',
    ids: [],
  });
  const [graceForKey, setGraceForKey] = useState<string | null>(null);
  const [offset, setOffset] = useState<{ key: string; ms: number }>({ key: '', ms: 0 });
  const [, setCueRevision] = useState(0);
  const [loading, setLoading] = useState<LoadingState | null>(null);
  const [selectError, setSelectError] = useState<SelectErrorState | null>(null);
  const [syncNotice, setSyncNotice] = useState<SubtitleSyncNotice | null>(null);
  const [searchNonce, setSearchNonce] = useState(0);

  const inVideoTracks = useMemo<InVideoSubtitleTrack[]>(
    () => [...embeddedTracks, ...nativeTracks],
    [embeddedTracks, nativeTracks],
  );

  const rawOnlineTracks = useMemo(
    () => (online.mediaKey === mediaKey ? online.tracks : EMPTY_TRACKS),
    [mediaKey, online],
  );

  const titleKey = media?.titles.join('\u0000') ?? '';
  const rankedTitles = useMemo(
    () => (titleKey ? titleKey.split('\u0000') : ([] as string[])),
    [titleKey],
  );
  const year = media?.year ?? null;

  const cachedForScope = cachedTracks.scopeKey === scopeKey ? cachedTracks.tracks : EMPTY_TRACKS;
  const offsets = syncOffsets.scopeKey === scopeKey ? syncOffsets.offsets : EMPTY_OFFSETS;

  const preferredTrackId = preference.scopeKey === scopeKey ? preference.trackId : null;
  const preferenceReady = preference.scopeKey === scopeKey && preference.status === 'ready';
  const preferenceOff = preferenceReady && preference.explicit && preference.trackId === null;
  const failedTrackIds = failedTracks.scopeKey === scopeKey ? failedTracks.ids : EMPTY_PROVIDER_IDS;

  const syncedTrackIds = useMemo(
    () =>
      [...offsets.entries()].filter(([, offsetMs]) => offsetMs !== 0).map(([trackId]) => trackId),
    [offsets],
  );

  const onlineTracks = useMemo(() => {
    const searchIds = new Set(rawOnlineTracks.map((track) => track.id));
    const cachedOnly = cachedForScope.filter((track) => !searchIds.has(track.id));
    return rankOnlineTracks([...rawOnlineTracks, ...cachedOnly], {
      titles: rankedTitles,
      year,
    });
  }, [cachedForScope, rankedTitles, rawOnlineTracks, year]);

  const allTracks = useMemo(
    () => [...inVideoTracks, ...onlineTracks],
    [inVideoTracks, onlineTracks],
  );
  const activeId = selection.scopeKey === scopeKey ? selection.id : null;
  const activeTrack = allTracks.find((track) => track.id === activeId) ?? null;
  const blocked =
    blockedProviders.scopeKey === scopeKey ? blockedProviders.providers : EMPTY_PROVIDERS;
  const graceExpired = graceForKey === mediaKey;
  const status: SubtitleSearchStatus = online.mediaKey === mediaKey ? online.status : 'idle';
  const cachedIds = useMemo(
    () => new Set(cachedForScope.map((track) => track.id)),
    [cachedForScope],
  );

  const offsetKey = `${scopeKey}|${activeTrack?.id ?? ''}`;
  const savedOffset = activeTrack ? (offsets.get(activeTrack.id) ?? 0) : 0;
  const offsetMs = offset.key === offsetKey ? offset.ms : savedOffset;
  const manual = manualFor === scopeKey;

  const offsetKeyRef = useRef(offsetKey);
  const offsetRef = useRef(offset);
  const savedOffsetRef = useRef(savedOffset);
  offsetKeyRef.current = offsetKey;
  offsetRef.current = offset;
  savedOffsetRef.current = savedOffset;

  mediaRef.current = media;
  mediaKeyRef.current = mediaKey;
  sourceKeyRef.current = normalizedSourceKey;
  scopeKeyRef.current = scopeKey;
  manualRef.current = manualFor;
  selectionRef.current = selection;
  activeTrackRef.current = activeTrack;

  const rememberCues = useCallback((trackId: string, cues: SubtitleCue[]): void => {
    cuesRef.current.set(trackId, cues);
    if (cuesRef.current.size > MAX_CACHED_FILES) {
      const oldest = cuesRef.current.keys().next().value;
      if (oldest !== undefined) cuesRef.current.delete(oldest);
    }
    if (mountedRef.current) setCueRevision((value) => value + 1);
  }, []);

  const showSyncNotice = useCallback((notice: SubtitleSyncNotice | null): void => {
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = null;
    }
    setSyncNotice(notice);
    if (notice) {
      noticeTimerRef.current = window.setTimeout(() => {
        noticeTimerRef.current = null;
        setSyncNotice(null);
      }, 5000);
    }
  }, []);

  const loadCues = useCallback(
    async (track: OnlineSubtitleTrack): Promise<SubtitleCue[]> => {
      const cached = cuesRef.current.get(track.id);
      if (cached) return cached;

      const pending = inFlightRef.current.get(track.id);
      if (pending) return pending;

      const request = (async () => {
        // The disk cache is tried before the provider: a file synced on a
        // previous session should play even when the provider is rate-limited.
        try {
          const stored = await platform.db.subtitles.getCachedTrack(track.id);
          if (stored && stored.cues.length > 0) {
            rememberCues(track.id, stored.cues);
            return stored.cues;
          }
        } catch {
          // A cache read must never block subtitles.
        }

        const adapter = platform.subtitles;
        if (!adapter) throw new AppError('unavailable');

        const file = await adapter.download(onlineDownloadRequest(track));
        const raw = file.bytes as unknown;
        const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw as ArrayLike<number>);
        const cues = await parseSubtitleBytesAsync(bytes, track.language);
        if (!cues.length) throw new AppError('upstream');
        rememberCues(track.id, cues);
        try {
          await platform.db.subtitles.putCachedTrack(toCachedTrackInput(track, cues));
        } catch {
          // Best-effort cache; playback still has the in-memory cues.
        }
        return cues;
      })();

      inFlightRef.current.set(track.id, request);
      try {
        return await request;
      } finally {
        inFlightRef.current.delete(track.id);
      }
    },
    [platform, rememberCues],
  );

  const flushPending = useCallback((): void => {
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    const pending = pendingSyncRef.current;
    pendingSyncRef.current = null;
    if (!pending) return;
    void platform.db.subtitles
      .setSync(pending.mediaKey, pending.sourceKey, pending.trackId, pending.offsetMs)
      .catch(() => undefined);
  }, [platform]);

  const scheduleSync = useCallback(
    (trackId: string, value: number): void => {
      const key = scopeKeyRef.current;
      const mediaKey = mediaKeyRef.current;
      const sourceKey = sourceKeyRef.current;
      if (!key || !mediaKey) return;

      setSyncOffsets((current) => {
        const base = current.scopeKey === key ? current.offsets : new Map<string, number>();
        const next = new Map(base);
        // Keep zero entries: they still say "this is the file the viewer
        // chose", which is useful when ranking the next search.
        next.set(trackId, value);
        return { scopeKey: key, offsets: next };
      });

      const pending = pendingSyncRef.current;
      if (pending && (pending.scopeKey !== key || pending.trackId !== trackId)) {
        flushPending();
      }
      pendingSyncRef.current = { scopeKey: key, mediaKey, sourceKey, trackId, offsetMs: value };
      if (syncTimerRef.current !== null) window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = window.setTimeout(() => {
        syncTimerRef.current = null;
        flushPending();
      }, SYNC_WRITE_DELAY_MS);
    },
    [flushPending],
  );

  const persistPreference = useCallback(
    (trackId: string | null): void => {
      const key = scopeKeyRef.current;
      const mediaKey = mediaKeyRef.current;
      const sourceKey = sourceKeyRef.current;
      if (!key || !mediaKey) return;
      pinnedRef.current = trackId ? { scopeKey: key, trackId } : null;
      setPreference((current) =>
        current.scopeKey === key
          ? { ...current, status: 'ready', trackId, explicit: true }
          : current,
      );
      void platform.db.subtitles.setPreference(mediaKey, sourceKey, trackId).catch(() => undefined);
    },
    [platform],
  );

  const applyTrackOffset = useCallback(
    (track: OnlineSubtitleTrack, value: number): void => {
      const ms = clampSubtitleOffsetMs(value);
      setOffset({ key: `${scopeKeyRef.current}|${track.id}`, ms });
      scheduleSync(track.id, ms);
      const pinned = pinnedRef.current;
      if (!pinned || pinned.scopeKey !== scopeKeyRef.current || pinned.trackId !== track.id) {
        persistPreference(track.id);
      }
    },
    [persistPreference, scheduleSync],
  );

  const setOffsetMs = useCallback(
    (value: number): void => {
      const track = activeTrackRef.current;
      if (track && (track.source === 'opensubtitles' || track.source === 'wyzie')) {
        applyTrackOffset(track, value);
        return;
      }
      setOffset({ key: offsetKeyRef.current, ms: clampSubtitleOffsetMs(value) });
    },
    [applyTrackOffset],
  );

  const nudgeOffsetMs = useCallback(
    (deltaMs: number): void => {
      const key = offsetKeyRef.current;
      const base = offsetRef.current.key === key ? offsetRef.current.ms : savedOffsetRef.current;
      setOffsetMs(base + (Number.isFinite(deltaMs) ? deltaMs : 0));
    },
    [setOffsetMs],
  );

  const syncAt = useCallback(
    (timeSeconds: number): void => {
      const track = activeTrackRef.current;
      if (!track || (track.source !== 'opensubtitles' && track.source !== 'wyzie')) {
        showSyncNotice({ kind: 'no-cues' });
        return;
      }
      const cues = cuesRef.current.get(track.id);
      if (!cues || cues.length === 0) {
        showSyncNotice({ kind: 'no-cues' });
        return;
      }

      const currentOffset =
        offsetRef.current.key === offsetKeyRef.current
          ? offsetRef.current.ms
          : savedOffsetRef.current;
      const expected = timeSeconds - currentOffset / 1000;
      let best: SubtitleCue | null = null;
      let bestDistance = Number.POSITIVE_INFINITY;
      for (const cue of cues) {
        const distance = Math.abs(cue.start - expected);
        if (distance < bestDistance) {
          best = cue;
          bestDistance = distance;
        }
      }
      if (!best || bestDistance > 30) {
        showSyncNotice({ kind: 'no-line' });
        return;
      }

      const offsetMs = clampSubtitleOffsetMs((timeSeconds - best.start) * 1000);
      applyTrackOffset(track, offsetMs);
      showSyncNotice({ kind: 'synced', offsetMs, cueText: best.text });
    },
    [applyTrackOffset, showSyncNotice],
  );

  const rejectActiveTrack = useCallback((): void => {
    const track = activeTrackRef.current;
    const key = scopeKeyRef.current;
    if (!track || !key) return;

    flushPending();
    setFailedTracks((current) => {
      const ids = current.scopeKey === key ? current.ids : ([] as string[]);
      return ids.includes(track.id)
        ? { scopeKey: key, ids }
        : { scopeKey: key, ids: [...ids, track.id] };
    });
    setManualFor(null);
    setSelection({ scopeKey: key, id: null });
    setSelectError(null);
    pinNextRef.current = true;
    showSyncNotice({ kind: 'rejected' });
  }, [flushPending, showSyncNotice]);

  const autoSelectOnline = useCallback(
    async (track: OnlineSubtitleTrack, allowFallback: boolean): Promise<void> => {
      const key = scopeKeyRef.current;
      if (!key) return;
      setLoading({ scopeKey: key, trackId: track.id });
      try {
        await loadCues(track);
        if (scopeKeyRef.current === key) {
          setSelectError((current) => (current?.scopeKey === key ? null : current));
        }
      } catch (error) {
        if (scopeKeyRef.current !== key) return;
        if (manualRef.current === key && !allowFallback) return;
        const currentSelection = selectionRef.current;
        if (
          manualRef.current === key &&
          currentSelection.scopeKey === key &&
          currentSelection.id !== track.id
        ) {
          return;
        }
        const providerWide = PROVIDER_WIDE_ERRORS.has(normalizeCmdError(error).code);
        setFailedTracks((current) => {
          const ids = current.scopeKey === key ? current.ids : ([] as string[]);
          return ids.includes(track.id)
            ? { scopeKey: key, ids }
            : { scopeKey: key, ids: [...ids, track.id] };
        });
        if (providerWide) {
          setBlockedProviders((current) => {
            const providers =
              current.scopeKey === key ? current.providers : ([] as SubtitleProviderId[]);
            return providers.includes(track.provider)
              ? { scopeKey: key, providers }
              : { scopeKey: key, providers: [...providers, track.provider] };
          });
        }
        setSelection((current) =>
          current.scopeKey === key && current.id === track.id
            ? { scopeKey: key, id: null }
            : current,
        );
        if (allowFallback) setManualFor(null);
        setSelectError({ scopeKey: key, message: subtitleDownloadErrorMessage(error) });
      } finally {
        setLoading((current) =>
          current?.scopeKey === key && current.trackId === track.id ? null : current,
        );
      }
    },
    [loadCues],
  );

  const select = useCallback(
    async (id: string | null): Promise<void> => {
      if (!scopeKey) return;
      pinNextRef.current = false;
      flushPending();
      setSelectError(null);
      showSyncNotice(null);
      setBlockedProviders({ scopeKey, providers: [] });
      setFailedTracks({ scopeKey, ids: [] });

      if (id === null) {
        setManualFor(scopeKey);
        setSelection({ scopeKey, id: null });
        persistPreference(null);
        return;
      }

      const track = allTracks.find((item) => item.id === id);
      if (!track) return;

      // Capture the file that is already in sync before the selection moves.
      // It becomes the timing reference for the new file.
      const previousTrack = activeTrack;
      const previousId = activeId;
      const previousOffset = previousTrack ? offsets.get(previousTrack.id) : undefined;
      const previousCues =
        previousTrack && previousTrack.source !== 'embedded' && previousTrack.source !== 'native'
          ? cuesRef.current.get(previousTrack.id)
          : undefined;
      const canAlign =
        preferenceReady &&
        previousTrack !== null &&
        previousTrack.id !== id &&
        previousOffset !== undefined &&
        previousCues !== undefined &&
        previousCues.length >= 12 &&
        !failedTrackIds.includes(previousTrack.id);

      setManualFor(scopeKey);
      setSelection({ scopeKey, id });
      persistPreference(id);

      if (track.source === 'embedded' || track.source === 'native') return;

      const alignIfPossible = (cues: SubtitleCue[]): void => {
        if (
          !canAlign ||
          !previousCues ||
          previousOffset === undefined ||
          offsets.has(track.id) ||
          cues.length < 12 ||
          scopeKeyRef.current !== scopeKey
        ) {
          return;
        }
        const alignment = alignSubtitleCues({ cues: previousCues, offsetMs: previousOffset }, cues);
        if (!alignment) return;
        if (alignment.confidence >= 0.55) {
          applyTrackOffset(track, alignment.offsetMs);
          showSyncNotice({
            kind: 'aligned',
            offsetMs: alignment.offsetMs,
            confidence: alignment.confidence,
          });
        } else {
          showSyncNotice({ kind: 'different-cut', confidence: alignment.confidence });
        }
      };

      const cachedCues = cuesRef.current.get(track.id);
      if (cachedCues) {
        alignIfPossible(cachedCues);
        return;
      }

      setLoading({ scopeKey, trackId: track.id });
      try {
        const cues = await loadCues(track);
        alignIfPossible(cues);
      } catch (error) {
        if (scopeKeyRef.current !== scopeKey) return;
        if (selectionRef.current.scopeKey !== scopeKey || selectionRef.current.id !== id) {
          return;
        }
        setSelection({ scopeKey, id: previousId });
        persistPreference(previousId);
        setSelectError({ scopeKey, message: subtitleDownloadErrorMessage(error) });
      } finally {
        setLoading((current) =>
          current?.scopeKey === scopeKey && current.trackId === track.id ? null : current,
        );
      }
    },
    [
      activeId,
      activeTrack,
      allTracks,
      applyTrackOffset,
      failedTrackIds,
      flushPending,
      loadCues,
      offsets,
      persistPreference,
      preferenceReady,
      scopeKey,
      showSyncNotice,
    ],
  );

  const retry = useCallback((): void => {
    setGraceForKey(null);
    setBlockedProviders({ scopeKey, providers: [] });
    setFailedTracks({ scopeKey, ids: [] });
    setSelectError(null);
    setSearchNonce((value) => value + 1);
  }, [scopeKey]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // The search belongs to the title, not the source: switching lanes keeps the
  // same result set and only reloads the source-specific sync profile.
  useEffect(() => {
    if (!mediaKey) {
      setOnline({ mediaKey: '', status: 'idle', tracks: [], error: null });
      return;
    }

    let cancelled = false;
    setOnline((current) => ({
      mediaKey,
      status: 'loading',
      tracks: current.mediaKey === mediaKey ? current.tracks : [],
      error: null,
    }));

    const adapter = platform.subtitles;
    if (!adapter) {
      setOnline({ mediaKey, status: 'unavailable', tracks: [], error: null });
      return;
    }

    void (async () => {
      try {
        const providerStatus = await adapter.status();
        if (cancelled) return;

        const openSubtitlesReady =
          providerStatus.openSubtitles.configured && providerStatus.openSubtitles.account;
        const wyzieReady = providerStatus.wyzie.configured;
        if (!openSubtitlesReady && !wyzieReady) {
          setOnline({
            mediaKey,
            status:
              providerStatus.openSubtitles.configured && !providerStatus.openSubtitles.account
                ? 'no-account'
                : 'no-key',
            tracks: [],
            error: null,
          });
          return;
        }

        const request = mediaRef.current;
        if (!request) return;
        const tracks = await adapter.search(request);
        if (cancelled) return;
        setOnline({
          mediaKey,
          status: 'ready',
          tracks: tracks.map(toOnlineTrack),
          error: null,
        });
      } catch (error) {
        if (cancelled) return;
        setOnline({
          mediaKey,
          status: 'error',
          tracks: [],
          error: subtitleSearchErrorMessage(error),
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [mediaKey, platform, searchNonce]);

  // Do not leave English embedded subtitles hidden for a very slow network
  // search; after a short grace period the automatic pick can move on.
  useEffect(() => {
    if (online.mediaKey !== mediaKey || online.status !== 'loading') return;
    const timer = window.setTimeout(() => setGraceForKey(mediaKey), 3500);
    return () => window.clearTimeout(timer);
  }, [mediaKey, online.mediaKey, online.status]);

  // A new source starts with a clean profile. Flush the old source's pending
  // write first so a quick lane switch cannot lose the last nudge.
  useEffect(() => {
    flushPending();
    setManualFor(null);
    setBlockedProviders({ scopeKey, providers: [] });
    setFailedTracks({ scopeKey, ids: [] });
    setLoading(null);
    setSelectError(null);
    setCachedTracks({ scopeKey, tracks: [] });
    setSyncOffsets({ scopeKey, offsets: new Map() });
    setOffset({ key: '', ms: 0 });
    pinnedRef.current = null;
    pinNextRef.current = false;
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = null;
    }
    setSyncNotice(null);
    return () => {
      flushPending();
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
        noticeTimerRef.current = null;
      }
    };
  }, [flushPending, scopeKey]);

  useEffect(() => {
    if (!mediaKey) {
      setPreference({ scopeKey, status: 'ready', trackId: null, explicit: false });
      setCachedTracks({ scopeKey, tracks: [] });
      setSyncOffsets({ scopeKey, offsets: new Map() });
      pinnedRef.current = null;
      return;
    }

    let cancelled = false;
    const key = scopeKey;
    const mediaKeyValue = mediaKey;
    const sourceKeyValue = normalizedSourceKey;
    setPreference({ scopeKey: key, status: 'loading', trackId: null, explicit: false });

    void (async () => {
      try {
        const [storedPreference, syncs] = await Promise.all([
          platform.db.subtitles.getPreference(mediaKeyValue, sourceKeyValue),
          platform.db.subtitles.listSync(mediaKeyValue, sourceKeyValue),
        ]);
        if (cancelled) return;

        let cachedTrack: OnlineSubtitleTrack | null = null;
        if (storedPreference?.trackId) {
          const storedTrack = await platform.db.subtitles.getCachedTrack(storedPreference.trackId);
          if (cancelled) return;
          if (storedTrack) cachedTrack = fromCachedTrack(storedTrack);
        }

        setSyncOffsets((current) => {
          const base = current.scopeKey === key ? current.offsets : new Map<string, number>();
          const loaded = new Map<string, number>(
            syncs.map((row) => [row.trackId, row.offsetMs] as const),
          );
          // A nudge made while the read was in flight wins over the stored row.
          for (const [trackId, offsetMs] of base) loaded.set(trackId, offsetMs);
          return { scopeKey: key, offsets: loaded };
        });

        if (cachedTrack) {
          const track = cachedTrack;
          setCachedTracks((current) => {
            const tracks = current.scopeKey === key ? current.tracks : [];
            return tracks.some((item) => item.id === track.id)
              ? { scopeKey: key, tracks }
              : { scopeKey: key, tracks: [...tracks, track] };
          });
        }

        if (manualRef.current !== key) {
          setPreference({
            scopeKey: key,
            status: 'ready',
            trackId: storedPreference?.trackId ?? null,
            explicit: storedPreference !== null,
          });
          pinnedRef.current = storedPreference?.trackId
            ? { scopeKey: key, trackId: storedPreference.trackId }
            : null;
        }
      } catch {
        if (cancelled) return;
        if (manualRef.current !== key) {
          setPreference({
            scopeKey: key,
            status: 'ready',
            trackId: null,
            explicit: false,
          });
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [mediaKey, normalizedSourceKey, platform, scopeKey]);

  // Automatic selection waits for the saved preference. A pinned track wins;
  // if it is gone, the normal Arabic-first picker takes over for this session.
  useEffect(() => {
    if (!mediaKey || !preferenceReady || manual) return;

    if (preferenceOff) {
      pinNextRef.current = false;
      setManualFor(scopeKey);
      setSelection({ scopeKey, id: null });
      return;
    }

    if (preferredTrackId) {
      const preferred = allTracks.find((track) => {
        if (track.id !== preferredTrackId) return false;
        // A rejection must win over the cache: "try next" has to move on even
        // when the rejected file is already downloaded.
        if (failedTrackIds.includes(track.id)) return false;
        if (cachedIds.has(track.id)) return true;
        if (
          track.source !== 'embedded' &&
          track.source !== 'native' &&
          blocked.includes(track.provider)
        ) {
          return false;
        }
        return true;
      });

      if (preferred) {
        if (preferred.id !== activeId) {
          pinNextRef.current = false;
          flushPending();
          setManualFor(scopeKey);
          setSelection({ scopeKey, id: preferred.id });
          if (preferred.source !== 'embedded' && preferred.source !== 'native') {
            void autoSelectOnline(preferred, true);
          }
        }
        return;
      }

      const settled =
        status === 'ready' ||
        status === 'error' ||
        status === 'unavailable' ||
        status === 'no-key' ||
        status === 'no-account';
      if (!settled) return;
    }

    const candidate = chooseAutoSubtitleTrack({
      embedded: inVideoTracks,
      online: onlineTracks,
      status,
      blockedProviders: blocked,
      excludedTrackIds: failedTrackIds,
      cachedTrackIds: [...cachedIds],
      graceExpired,
    });

    if (!candidate) {
      if (activeId && !allTracks.some((track) => track.id === activeId)) {
        setSelection({ scopeKey, id: null });
      }
      return;
    }

    if (candidate.id === activeId) return;
    flushPending();
    setSelection({ scopeKey, id: candidate.id });
    // After "try next", pin the replacement so the rejected file is not the
    // saved preference when the player is reopened.
    if (pinNextRef.current) {
      pinNextRef.current = false;
      persistPreference(candidate.id);
    }
    if (candidate.source !== 'embedded' && candidate.source !== 'native') {
      void autoSelectOnline(candidate, false);
    }
  }, [
    activeId,
    allTracks,
    autoSelectOnline,
    blocked,
    cachedIds,
    failedTrackIds,
    flushPending,
    graceExpired,
    inVideoTracks,
    manual,
    mediaKey,
    onlineTracks,
    persistPreference,
    preferenceOff,
    preferenceReady,
    preferredTrackId,
    scopeKey,
    status,
  ]);

  return {
    embeddedTracks: inVideoTracks,
    onlineTracks,
    activeTrack,
    activeCues:
      activeTrack && activeTrack.source !== 'embedded' && activeTrack.source !== 'native'
        ? (cuesRef.current.get(activeTrack.id) ?? null)
        : null,
    status,
    searchError: online.mediaKey === mediaKey ? online.error : null,
    selectError: selectError?.scopeKey === scopeKey ? selectError.message : null,
    loadingTrackId: loading?.scopeKey === scopeKey ? loading.trackId : null,
    offsetMs,
    syncedTrackIds,
    syncNotice,
    setOffsetMs,
    nudgeOffsetMs,
    syncAt,
    rejectActiveTrack,
    select,
    retry,
  };
}
