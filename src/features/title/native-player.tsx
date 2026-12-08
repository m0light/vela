import { Captions, LoaderCircle, Play, RotateCcw, X } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type Hls from 'hls.js';
import hlsWorkerPath from 'hls.js/dist/hls.worker.js?url';
import type { MediaPlayerClass } from 'dashjs';
import { Artwork } from '@/components/media/artwork';
import { toastError, toastSuccess } from '@/components/ui/toast';
import {
  isSubtitleTextTrack,
  readEmbeddedTracks,
  SubtitleOverlay,
  formatSubtitleOffset,
  subtitleLanguageLabel,
  subtitleSyncNoticeText,
  usePlayerSubtitles,
  type EmbeddedSubtitleTrack,
  type NativeSubtitleTrack,
} from '@/features/subtitles';
import { formatPlaybackTime } from '@/lib/playback/time';
import { displayModeObjectFit, nextDisplayMode } from '@/lib/playback/display-mode';
import type { NativeStream } from '@/lib/playback/types';
import type { NativePlayerOpenRequest } from '@/lib/playback/native-player-types';
import { playerHlsConfig } from '@/lib/playback/hls-config';
import {
  closestLevel,
  highestLevel,
  qualityHeightFromSetting,
} from '@/lib/playback/player-preferences';
import { PlayerControls } from './player-controls';
import { PlayerMobileDeck } from './player-mobile-deck';
import { PlayerIcon, PlayerPlayPause } from './player-motion';
import { PlayerSettingsMenu } from './player-settings-menu';
import { PlayerSubtitlesPanel } from './player-subtitles-panel';
import { useSmallPlayer } from './use-small-player';
import type { AudioOption, PlayerQuality, QualityLevel } from './player-types';
import { useNativePlayback } from './use-native-playback';
import { createVideoClock } from './use-video-progress';
import { useBackHandler } from '@/lib/hooks/use-back-handler';
import { usePlatform } from '@/lib/platform/provider';
import { useSettings } from '@/lib/settings/use-settings';
import { strings } from '@/lib/strings';
import {
  SUBTITLE_OFFSET_LARGE_STEP_MS,
  SUBTITLE_OFFSET_STEP_MS,
  normalizeSubtitleLanguage,
  type SubtitleSearchRequest,
} from '@/lib/subtitles';

type UpNext = 'idle' | 'autoplay' | 'manual';

interface StatsSnapshot {
  quality: string;
  bandwidth: string;
  buffer: string;
  dropped: string;
  readyState: number;
}

export interface NativePlayerHandle {
  /** Closes the topmost player layer; false when nothing was open. */
  closeTopLayer: () => boolean;
}

export interface NativePlayerProps {
  stream: NativeStream;
  title: string;
  startAtSeconds: number;
  autoplay: boolean;
  fullscreen: boolean;
  onToggleFullscreen: () => void;
  /** Identifies the playing movie/episode for the OpenSubtitles search. */
  subtitleRequest: SubtitleSearchRequest | null;
  /** Stable identity for the resolved stream, so subtitle sync follows the source. */
  sourceKey?: string | undefined;
  /** Movie/show name for OS media controls; `title` is the episode label. */
  seriesTitle?: string | undefined;
  /** Full URL for the now-playing artwork. */
  mediaArtwork?: string | null | undefined;
  /** Present when a previous/next episode exists in the current season. */
  previousLabel?: string | undefined;
  nextLabel?: string | undefined;
  nextStillPath?: string | null | undefined;
  onPrevious?: (() => void) | undefined;
  onNext?: (() => void) | undefined;
  onProgress?:
    ((positionSeconds: number, durationSeconds: number, final?: boolean) => void) | undefined;
  onFatalError?: ((reason: string, positionSeconds: number) => void) | undefined;
  /** Shared with the dialog so the countdown survives episode changes. */
  sleepDeadline?: number | null | undefined;
  sleepAtEnd?: boolean | undefined;
  onSleepChange?: ((deadline: number | null, atEnd: boolean) => void) | undefined;
  /** Deadline for the “still watching?” guard, owned by the dialog. */
  watchDeadline?: number | null | undefined;
  onExtendWatch?: (() => void) | undefined;
  onDismiss?: (() => void) | undefined;
  /** Lets the dialog header follow the player's auto-hide behaviour. */
  onControlsVisibilityChange?: ((visible: boolean) => void) | undefined;
  /** Keeps the chrome visible while an external panel owns the screen. */
  chromePinned?: boolean | undefined;
  ref?: React.Ref<NativePlayerHandle> | undefined;
}

const AUTOPLAY_SECONDS = 10;
const CONTROLS_HIDE_MS = 3000;
const SEEK_FLASH_MS = 900;
const OFFSET_FLASH_MS = 1200;
const STILL_WATCHING_MS = 2 * 60 * 60 * 1000;
const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;
const FRAME_SECONDS = 1 / 24;
/** A click this soon after pointer movement only wakes the chrome. */
const WAKE_CLICK_GRACE_MS = 1200;

type ShortcutLabel = keyof typeof strings.title.shortcutLabels;
type ShortcutGroup = keyof typeof strings.title.shortcutGroups;

/** Shortcut rows grouped by what they act on. `keys` is display text only. */
const SHORTCUT_GROUPS: readonly {
  group: ShortcutGroup;
  rows: readonly { keys: string; label: ShortcutLabel }[];
}[] = [
  {
    group: 'playback',
    rows: [
      { keys: 'Space / K', label: 'playPause' },
      { keys: '←', label: 'seekBack' },
      { keys: '→', label: 'seekForward' },
      { keys: 'Shift + ←', label: 'seekFarBack' },
      { keys: 'Shift + →', label: 'seekFarForward' },
      { keys: 'J', label: 'seekBack' },
      { keys: 'L', label: 'seekForward' },
      { keys: '↑ / ↓', label: 'volume' },
      { keys: 'Shift + ↑ / ↓', label: 'boost' },
      { keys: 'M', label: 'mute' },
      { keys: 'F / Shift + F', label: 'fullscreen' },
      { keys: '< / >', label: 'speed' },
      { keys: ', / .', label: 'frame' },
      { keys: '0–9', label: 'percent' },
      { keys: '[ / ]', label: 'loopStart' },
      { keys: 'Shift + [', label: 'loopClear' },
      { keys: '?', label: 'help' },
      { keys: 'Esc', label: 'close' },
    ],
  },
  {
    group: 'subtitles',
    rows: [
      { keys: 'Z / X', label: 'subtitleOffset' },
      { keys: 'Shift + Z / X', label: 'subtitleOffsetFar' },
      { keys: 'S', label: 'syncSubtitle' },
    ],
  },
  {
    group: 'episodes',
    rows: [
      { keys: 'P', label: 'previousEpisode' },
      { keys: 'N', label: 'nextEpisode' },
    ],
  },
];

function isHlsUrl(url: string): boolean {
  return /\.m3u8(?:$|[?#&])/i.test(url);
}

/** VidPrime's Prime lane is a DASH manifest behind an extensionless proxy. */
function isDashUrl(url: string): boolean {
  return /\.mpd(?:$|[?#&])/i.test(url) || /\/dash[-_/]/i.test(url);
}

function streamFormat(stream: NativeStream): 'hls' | 'dash' | 'file' {
  if (stream.format) return stream.format;
  if (isDashUrl(stream.url)) return 'dash';
  if (isHlsUrl(stream.url)) return 'hls';
  return 'file';
}

interface DashInstance extends MediaPlayerClass {
  getBitrateInfoListFor(type: 'audio' | 'video'): Array<{
    qualityIndex: number;
    height: number;
    bitrate: number;
  }>;
  setQualityFor(type: 'audio' | 'video', index: number): void;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function NativePlayer({
  stream,
  title,
  startAtSeconds,
  autoplay,
  fullscreen,
  onToggleFullscreen,
  subtitleRequest,
  sourceKey,
  seriesTitle,
  mediaArtwork,
  previousLabel,
  nextLabel,
  nextStillPath,
  onPrevious,
  onNext,
  onProgress,
  onFatalError,
  sleepDeadline,
  sleepAtEnd,
  onSleepChange,
  watchDeadline,
  onExtendWatch,
  onDismiss,
  onControlsVisibilityChange,
  chromePinned = false,
  ref,
}: NativePlayerProps): React.JSX.Element {
  const platform = usePlatform();
  const { settings, update } = useSettings();
  const smallScreen = useSmallPlayer();
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const dashRef = useRef<DashInstance | null>(null);
  const clickTimerRef = useRef<number | null>(null);
  const sleepChangeRef = useRef(onSleepChange);
  const boostRef = useRef(settings.playerVolumeBoost);
  const audioContextRef = useRef<AudioContext | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const sourceNodeRef = useRef<MediaElementAudioSourceNode | null>(null);
  const autoMutedRef = useRef(false);
  const loopARef = useRef<number | null>(null);
  const loopBRef = useRef<number | null>(null);
  const touchStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const lastTouchTapRef = useRef<{ x: number; time: number } | null>(null);
  const touchTapTimerRef = useRef<number | null>(null);
  const suppressClickRef = useRef(false);
  const wakeRevealAtRef = useRef(0);
  const startAppliedRef = useRef(false);
  const lastReportRef = useRef(0);
  const lastPositionStateRef = useRef(0);
  const progressRef = useRef(onProgress);
  const fatalRef = useRef(onFatalError);
  const controlsVisibilityRef = useRef(onControlsVisibilityChange);
  const failRef = useRef<(reason: string) => void>(() => undefined);
  const fullscreenRef = useRef(onToggleFullscreen);
  const nextRef = useRef(onNext);
  const previousRef = useRef(onPrevious);
  const autoplayRef = useRef(autoplay);
  const settingsRef = useRef(settings);
  const updateRef = useRef(update);
  const levelsRef = useRef<QualityLevel[]>([]);
  /** Auto is quality-first: it pins the top level instead of letting ABR drop it. */
  const autoHighestRef = useRef(false);
  const hideTimerRef = useRef<number | null>(null);
  const hydratedRef = useRef(false);
  /** Stream key whose saved quality preference has already been applied. */
  const nativePreferenceRef = useRef<string | null>(null);

  const [embeddedTracks, setEmbeddedTracks] = useState<EmbeddedSubtitleTrack[]>([]);

  progressRef.current = onProgress;
  fatalRef.current = onFatalError;
  controlsVisibilityRef.current = onControlsVisibilityChange;
  fullscreenRef.current = onToggleFullscreen;
  nextRef.current = onNext;
  previousRef.current = onPrevious;
  autoplayRef.current = autoplay;
  settingsRef.current = settings;
  updateRef.current = update;
  sleepChangeRef.current = onSleepChange;

  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [waiting, setWaiting] = useState(true);
  const [volume, setVolume] = useState(settings.playerVolume);
  const [muted, setMuted] = useState(settings.playerMuted);
  const [rate, setRate] = useState(settings.playerRate);
  const [quality, setQuality] = useState<PlayerQuality>('auto');
  const [levels, setLevels] = useState<QualityLevel[]>([]);
  const [audioTracks, setAudioTracks] = useState<AudioOption[]>([]);
  const [audioTrack, setAudioTrack] = useState(0);
  const [subtitlesOpen, setSubtitlesOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsSubmenu, setSettingsSubmenu] = useState<
    'quality' | 'audio' | 'speed' | 'display' | 'sleep' | null
  >(null);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [upNext, setUpNext] = useState<UpNext>('idle');
  const [countdown, setCountdown] = useState(AUTOPLAY_SECONDS);
  const [seekFlash, setSeekFlash] = useState<{ delta: number; target: number } | null>(null);
  const [offsetFlash, setOffsetFlash] = useState<number | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [pipActive, setPipActive] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const [stats, setStats] = useState<StatsSnapshot | null>(null);
  const [stillWatchingOpen, setStillWatchingOpen] = useState(false);
  const [boost, setBoost] = useState(settings.playerVolumeBoost);
  const [sleepRemaining, setSleepRemaining] = useState<number | null>(null);
  const [loopA, setLoopA] = useState<number | null>(null);
  const [loopB, setLoopB] = useState<number | null>(null);
  const [nativeAttempt, setNativeAttempt] = useState(0);
  const [landscape, setLandscape] = useState<boolean>(
    () =>
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(orientation: landscape)').matches ?? false),
  );

  // Menus and the shortcuts sheet are the topmost player layers; Android back
  // should dismiss them without leaving playback or opening a route.
  useBackHandler(subtitlesOpen || helpOpen || settingsOpen, () => {
    setSubtitlesOpen(false);
    setHelpOpen(false);
    setSettingsOpen(false);
  });

  const closeTopLayer = useCallback((): boolean => {
    if (settingsOpen) {
      setSettingsOpen(false);
      setSettingsSubmenu(null);
      return true;
    }
    if (subtitlesOpen) {
      setSubtitlesOpen(false);
      return true;
    }
    if (helpOpen) {
      setHelpOpen(false);
      return true;
    }
    if (stillWatchingOpen) {
      setStillWatchingOpen(false);
      return true;
    }
    return false;
  }, [helpOpen, settingsOpen, stillWatchingOpen, subtitlesOpen]);

  useImperativeHandle(ref, () => ({ closeTopLayer }), [closeTopLayer]);

  boostRef.current = boost;

  const nativeAdapter = platform.player ?? null;
  const isNative = nativeAdapter !== null;
  const displayMode = settings.playerDisplayMode;
  const setOrientation = platform.setOrientation;
  const canRotate = setOrientation !== undefined;
  const nativeStreamUrl = stream.url;
  const nativeFormat = streamFormat(stream);

  const handleEnded = useCallback((): void => {
    setPlaying(false);
    setWaiting(false);
    if (sleepAtEnd) {
      toastSuccess(strings.title.sleepEpisodeEnded);
      sleepChangeRef.current?.(null, false);
      setUpNext('idle');
      return;
    }
    if (!nextLabel || !onNext) return;
    if (settingsRef.current.autoplayNext) {
      setCountdown(AUTOPLAY_SECONDS);
      setUpNext('autoplay');
    } else {
      setUpNext('manual');
    }
  }, [nextLabel, onNext, sleepAtEnd]);

  const nativeRequest = useMemo<NativePlayerOpenRequest | null>(() => {
    if (!nativeAdapter) return null;
    return {
      stream: nativeStreamUrl,
      format: nativeFormat,
      startAtSeconds,
      autoplay,
      server: null,
    };
  }, [autoplay, nativeAdapter, nativeFormat, nativeStreamUrl, startAtSeconds]);

  const native = useNativePlayback({
    adapter: nativeAdapter,
    request: nativeRequest,
    attempt: nativeAttempt,
    onProgress: (position, duration, final) => {
      progressRef.current?.(position, duration, final);
    },
    onEnded: handleEnded,
    onError: (message, position) => {
      setWaiting(false);
      setFailed(true);
      fatalRef.current?.(message ?? 'media', position);
    },
  });

  // ExoPlayer reports one rung per resolution; the height doubles as the menu
  // identity, so a pinned choice survives a track-list refresh.
  const nativeLevels = useMemo<QualityLevel[]>(
    () =>
      native.state.levels.map((level) => ({
        index: level.height,
        height: level.height,
        label: `${level.height}p`,
        frameRate: null,
        bitrate: level.bitrate,
      })),
    [native.state.levels],
  );

  const nativeAudioTracks = useMemo<AudioOption[]>(
    () =>
      native.state.audioTracks.map((track, index) => ({
        index,
        label: track.label || `${strings.title.audio} ${index + 1}`,
        lang: track.language ?? '',
      })),
    [native.state.audioTracks],
  );

  const nativeSubtitleTracks = useMemo<NativeSubtitleTrack[]>(
    () =>
      native.state.subtitleTracks.map((track) => ({
        id: track.id,
        source: 'native' as const,
        language: normalizeSubtitleLanguage(track.language ?? '') || (track.language ?? ''),
        label: track.label,
        forced: track.forced,
      })),
    [native.state.subtitleTracks],
  );

  const subtitles = usePlayerSubtitles({
    media: subtitleRequest,
    embeddedTracks,
    nativeTracks: nativeSubtitleTracks,
    sourceKey,
  });
  const nudgeSubtitleOffset = subtitles.nudgeOffsetMs;
  const syncSubtitle = subtitles.syncAt;
  const syncNoticeText = subtitles.syncNotice ? subtitleSyncNoticeText(subtitles.syncNotice) : null;

  const displayedLevels = isNative ? nativeLevels : levels;
  const displayedQuality: PlayerQuality = isNative ? (native.state.qualityHeight ?? 'auto') : quality;
  const displayedAudioTracks = isNative ? nativeAudioTracks : audioTracks;
  const displayedAudioTrack = isNative
    ? Math.max(
        0,
        native.state.audioTracks.findIndex((track) => track.selected),
      )
    : audioTrack;

  const {
    pause: nativePause,
    play: nativePlay,
    seek: nativeSeek,
    setVolume: nativeSetVolume,
    setRate: nativeSetRate,
    setQuality: nativeSetQuality,
    setDisplayMode: nativeSetDisplayMode,
    setAudio: nativeSetAudio,
    setSubtitle: nativeSetSubtitle,
  } = native;

  useEffect(() => {
    if (!isNative) return;
    setReady(native.state.ready);
    setPlaying(native.state.playing);
    setWaiting(native.state.waiting);
    setFailed(native.state.error !== null);
  }, [isNative, native.state]);

  // A paused engine is not buffering. This also clears a stale event that
  // arrived while the pause command was in flight.
  useEffect(() => {
    if (isNative && ready && !playing) setWaiting(false);
  }, [isNative, playing, ready]);

  useEffect(() => {
    if (!isNative) return;
    document.documentElement.dataset.nativeSurface = 'true';
    return () => {
      delete document.documentElement.dataset.nativeSurface;
    };
  }, [isNative]);

  // The renderer owns the display mode preference; the engine only needs the
  // command. The hook replays the last value after a new stream opens.
  useEffect(() => {
    if (isNative) nativeSetDisplayMode(displayMode);
  }, [displayMode, isNative, nativeSetDisplayMode]);

  // Rotate the activity around the player, then release the lock on close so
  // the rest of the app follows the device again.
  useEffect(() => {
    if (!setOrientation || typeof window === 'undefined') return;
    const query = window.matchMedia?.('(orientation: landscape)');
    const update = (): void => {
      setLandscape(window.matchMedia?.('(orientation: landscape)').matches ?? false);
    };
    query?.addEventListener?.('change', update);
    window.addEventListener('orientationchange', update);
    return () => {
      query?.removeEventListener?.('change', update);
      window.removeEventListener('orientationchange', update);
    };
  }, [setOrientation]);

  useEffect(() => {
    if (!setOrientation) return;
    return () => {
      void setOrientation('auto').catch(() => undefined);
    };
  }, [setOrientation]);

  // Apply the saved start quality once per stream, then leave the user's
  // in-player choice alone even if a track refresh re-emits the ladder.
  const nativeStreamKey = `${nativeAttempt}|${nativeStreamUrl}`;
  useEffect(() => {
    if (!isNative || nativeLevels.length === 0) return;
    if (nativePreferenceRef.current === nativeStreamKey) return;
    nativePreferenceRef.current = nativeStreamKey;

    const saved = settingsRef.current.playerQuality;
    const preferredHeight =
      saved === 'auto' ? qualityHeightFromSetting(settingsRef.current.preferredQuality) : saved;
    if (preferredHeight === null) return;

    const index = closestLevel(nativeLevels, preferredHeight);
    const level = nativeLevels.find((entry) => entry.index === index);
    if (level?.height) nativeSetQuality(level.height);
  }, [isNative, nativeLevels, nativeSetQuality, nativeStreamKey]);

  // The React subtitle controller is the single source of truth: it turns the
  // engine's text track on for embedded cues and off for online ones. A track
  // id from the previous stream must not be replayed against the new track
  // list after a server switch.
  const activeNativeSubtitle =
    subtitles.activeTrack?.source === 'native' ? subtitles.activeTrack : null;
  const activeNativeSubtitleId =
    activeNativeSubtitle &&
    nativeSubtitleTracks.some((track) => track.id === activeNativeSubtitle.id)
      ? activeNativeSubtitle.id
      : null;
  useEffect(() => {
    if (!isNative) return;
    nativeSetSubtitle(activeNativeSubtitleId);
  }, [activeNativeSubtitleId, isNative, nativeSetSubtitle]);

  const htmlClock = useMemo(() => createVideoClock(videoRef), []);
  const clock = isNative ? native.clock : htmlClock;

  const togglePlay = useCallback((): void => {
    if (upNext !== 'idle') setUpNext('idle');
    if (isNative) {
      if (playing) nativePause();
      else nativePlay();
      return;
    }
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) void video.play().catch(() => undefined);
    else video.pause();
  }, [isNative, nativePause, nativePlay, playing, upNext]);

  const changeVolume = useCallback((next: number): void => {
    const clamped = clamp(next, 0, 1);
    setVolume(clamped);
    setMuted(clamped === 0);
  }, []);

  const report = (video: HTMLVideoElement, force = false, final = false): void => {
    if (!progressRef.current || !Number.isFinite(video.duration) || video.duration <= 0) return;
    const now = Date.now();
    if (!force && now - lastReportRef.current < 5000) return;
    lastReportRef.current = now;
    progressRef.current(video.currentTime, video.duration, final);
  };

  const updateMediaPosition = useCallback((video: HTMLVideoElement, force = false): void => {
    if (!('mediaSession' in navigator)) return;
    if (!Number.isFinite(video.duration) || video.duration <= 0) return;
    const now = Date.now();
    if (!force && now - lastPositionStateRef.current < 1000) return;
    lastPositionStateRef.current = now;
    try {
      navigator.mediaSession.setPositionState({
        duration: video.duration,
        playbackRate: video.playbackRate,
        position: Math.min(Math.max(video.currentTime, 0), video.duration),
      });
    } catch {
      // Some shells reject position updates before metadata is ready.
    }
  }, []);

  const playbackCurrentTime = useCallback((): number => {
    if (isNative) return native.clock.read().current;
    const video = videoRef.current;
    return video && Number.isFinite(video.currentTime) ? video.currentTime : 0;
  }, [isNative, native.clock]);

  const playbackDuration = useCallback((): number => {
    if (isNative) return native.clock.read().duration;
    const video = videoRef.current;
    return video && Number.isFinite(video.duration) ? video.duration : 0;
  }, [isNative, native.clock]);

  const seekTo = useCallback(
    (next: number, flashDelta = 0): void => {
      const total = playbackDuration();
      const target = clamp(next, 0, total > 0 ? total : Math.max(0, next));
      if (isNative) {
        nativeSeek(target);
      } else {
        const video = videoRef.current;
        if (!video) return;
        video.currentTime = target;
        updateMediaPosition(video, true);
      }
      if (flashDelta !== 0) setSeekFlash({ delta: flashDelta, target });
    },
    [isNative, nativeSeek, playbackDuration, updateMediaPosition],
  );

  /** Committed by the seek bar after a drag, or on a discrete keyboard seek. */
  const seekFromBar = useCallback(
    (target: number): void => {
      seekTo(target, target - playbackCurrentTime());
    },
    [playbackCurrentTime, seekTo],
  );

  const seekBy = useCallback(
    (delta: number): void => {
      seekTo(playbackCurrentTime() + delta, delta);
    },
    [playbackCurrentTime, seekTo],
  );

  const pausePlayback = useCallback((): void => {
    if (isNative) {
      nativePause();
      return;
    }
    videoRef.current?.pause();
  }, [isNative, nativePause]);

  const playPlayback = useCallback((): void => {
    if (isNative) {
      nativePlay();
      return;
    }
    void videoRef.current?.play().catch(() => undefined);
  }, [isNative, nativePlay]);

  const markLoopStart = useCallback((): void => {
    const current = playbackCurrentTime();
    loopARef.current = current;
    setLoopA(current);
    if (loopBRef.current !== null && loopBRef.current <= current) {
      loopBRef.current = null;
      setLoopB(null);
    }
    toastSuccess(strings.title.loopStart);
  }, [playbackCurrentTime]);

  const markLoopEnd = useCallback((): void => {
    const current = playbackCurrentTime();
    loopBRef.current = current;
    setLoopB(current);
    toastSuccess(strings.title.loopEnd);
  }, [playbackCurrentTime]);

  const clearLoop = useCallback((): void => {
    loopARef.current = null;
    loopBRef.current = null;
    setLoopA(null);
    setLoopB(null);
    toastSuccess(strings.title.loopCleared);
  }, []);

  const clearHideTimer = useCallback((): void => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const armHide = useCallback((): void => {
    clearHideTimer();
    if (
      !playing ||
      subtitlesOpen ||
      settingsOpen ||
      helpOpen ||
      chromePinned ||
      stillWatchingOpen ||
      failed ||
      waiting ||
      upNext !== 'idle' ||
      mobileSheetOpen
    ) {
      return;
    }
    hideTimerRef.current = window.setTimeout(() => setControlsVisible(false), CONTROLS_HIDE_MS);
  }, [
    chromePinned,
    clearHideTimer,
    failed,
    helpOpen,
    mobileSheetOpen,
    playing,
    settingsOpen,
    stillWatchingOpen,
    subtitlesOpen,
    upNext,
    waiting,
  ]);

  const revealControls = useCallback((): void => {
    setControlsVisible(true);
    armHide();
  }, [armHide]);

  // Closing a panel re-arms the idle timer so the chrome can fade again.
  useEffect(() => {
    if (settingsOpen || subtitlesOpen || helpOpen || stillWatchingOpen || upNext !== 'idle') return;
    armHide();
  }, [armHide, helpOpen, settingsOpen, stillWatchingOpen, subtitlesOpen, upNext]);

  const hideControls = useCallback((): void => {
    clearHideTimer();
    setControlsVisible(false);
  }, [clearHideTimer]);

  const cycleDisplayMode = useCallback((): void => {
    const next = nextDisplayMode(settingsRef.current.playerDisplayMode);
    updateRef.current({ playerDisplayMode: next });
    revealControls();
  }, [revealControls]);

  const rotateScreen = useCallback((): void => {
    if (!setOrientation) return;
    const next = landscape ? 'portrait' : 'landscape';
    setLandscape(!landscape);
    void setOrientation(next).catch(() => undefined);
  }, [landscape, setOrientation]);

  const handleMobileSheet = useCallback(
    (open: boolean): void => {
      setMobileSheetOpen(open);
      if (!open) armHide();
    },
    [armHide],
  );

  useEffect(() => {
    setControlsVisible(true);
    armHide();
    return clearHideTimer;
  }, [armHide, clearHideTimer]);

  // The dialog's own top bar lives outside this component; let it fade with
  // the controls so nothing stays pinned while the mouse is idle.
  useEffect(() => {
    controlsVisibilityRef.current?.(controlsVisible);
  }, [controlsVisible]);

  // Never leave keyboard focus on a control that just became inert.
  useEffect(() => {
    if (controlsVisible) return;
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && containerRef.current?.contains(focused)) {
      focused.blur();
    }
  }, [controlsVisible]);

  useEffect(() => {
    if (isNative) {
      nativeSetVolume(volume, muted);
      return;
    }
    const video = videoRef.current;
    if (!video) return;
    video.volume = volume;
    video.muted = muted;
  }, [isNative, muted, nativeSetVolume, volume]);

  useEffect(() => {
    if (isNative) {
      nativeSetRate(rate);
      return;
    }
    const video = videoRef.current;
    if (!video) return;
    video.playbackRate = rate;
  }, [isNative, nativeSetRate, rate]);

  // Persist preferences after the first render so opening a player does not
  // rewrite the stored values with their own defaults.
  useEffect(() => {
    if (!hydratedRef.current || autoMutedRef.current) return;
    const timer = window.setTimeout(
      () => updateRef.current({ playerVolume: volume, playerMuted: muted }),
      500,
    );
    return () => window.clearTimeout(timer);
  }, [muted, volume]);

  useEffect(() => {
    if (!hydratedRef.current) return;
    updateRef.current({ playerRate: rate });
  }, [rate]);

  useEffect(() => {
    if (!hydratedRef.current) return;
    updateRef.current({ playerVolumeBoost: boost });
  }, [boost]);

  useEffect(() => {
    if (isNative) return;
    const video = videoRef.current;
    if (!video) return;
    if (boost <= 1 && !audioContextRef.current) return;

    let context = audioContextRef.current;
    if (!context) {
      const AudioCtor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return;
      try {
        context = new AudioCtor();
        audioContextRef.current = context;
        sourceNodeRef.current = context.createMediaElementSource(video);
        gainNodeRef.current = context.createGain();
        sourceNodeRef.current.connect(gainNodeRef.current);
        gainNodeRef.current.connect(context.destination);
      } catch {
        // Web Audio may be unavailable; playback stays at normal volume.
        return;
      }
    }

    void context.resume().catch(() => undefined);
    if (gainNodeRef.current) gainNodeRef.current.gain.value = boost;
  }, [boost, isNative]);

  useEffect(() => {
    if (isNative || !settings.muteWhenUnfocused) return;
    const onBlur = (): void => {
      const video = videoRef.current;
      if (!video || video.paused || video.muted) return;
      autoMutedRef.current = true;
      video.muted = true;
    };
    const onFocus = (): void => {
      if (!autoMutedRef.current) return;
      autoMutedRef.current = false;
      const video = videoRef.current;
      if (video) video.muted = false;
    };
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    return () => {
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
    };
  }, [isNative, settings.muteWhenUnfocused]);

  useEffect(() => {
    if (!sleepDeadline) {
      setSleepRemaining(null);
      return;
    }
    let fired = false;
    const tick = (): void => {
      if (fired) return;
      const remaining = Math.max(0, Math.ceil((sleepDeadline - Date.now()) / 1000));
      setSleepRemaining(remaining);
      if (remaining > 0) return;
      fired = true;
      pausePlayback();
      toastSuccess(strings.title.sleepTimerEnded);
      sleepChangeRef.current?.(null, false);
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [pausePlayback, sleepDeadline]);

  useEffect(() => {
    if (!playing || stillWatchingOpen) return;
    const deadline = watchDeadline ?? Date.now() + STILL_WATCHING_MS;
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      pausePlayback();
      setStillWatchingOpen(true);
      return;
    }
    const timer = window.setTimeout(() => {
      pausePlayback();
      setStillWatchingOpen(true);
    }, remaining);
    return () => window.clearTimeout(timer);
  }, [pausePlayback, playing, stillWatchingOpen, watchDeadline]);

  useEffect(() => {
    if (!statsOpen) {
      setStats(null);
      return;
    }
    const update = (): void => {
      const video = videoRef.current;
      if (!video) return;
      const hls = hlsRef.current;
      const activeLevel =
        hls && hls.currentLevel >= 0
          ? levelsRef.current.find((level) => level.index === hls.currentLevel)
          : undefined;
      const quality = hls?.autoLevelEnabled
        ? `${strings.title.qualityAuto}${activeLevel ? ` · ${activeLevel.label}` : ''}`
        : (activeLevel?.label ?? '—');
      const bandwidth =
        hls?.bandwidthEstimate && Number.isFinite(hls.bandwidthEstimate)
          ? `${(hls.bandwidthEstimate / 1_000_000).toFixed(1)} Mbps`
          : '—';
      const lastRange = video.buffered.length
        ? video.buffered.end(video.buffered.length - 1) - video.currentTime
        : 0;
      const playback = video.getVideoPlaybackQuality?.();
      setStats({
        quality,
        bandwidth,
        buffer: `${Math.max(0, lastRange).toFixed(0)}s`,
        dropped: playback ? `${playback.droppedVideoFrames}/${playback.totalVideoFrames}` : '—',
        readyState: video.readyState,
      });
    };
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [statsOpen, stream.url]);

  useEffect(
    () => () => {
      sourceNodeRef.current?.disconnect();
      gainNodeRef.current?.disconnect();
      void audioContextRef.current?.close().catch(() => undefined);
    },
    [],
  );

  useEffect(() => {
    hydratedRef.current = true;
  }, []);

  useEffect(() => {
    if (!seekFlash) return;
    const timer = window.setTimeout(() => setSeekFlash(null), SEEK_FLASH_MS);
    return () => window.clearTimeout(timer);
  }, [seekFlash]);

  useEffect(() => {
    if (offsetFlash === null) return;
    const timer = window.setTimeout(() => setOffsetFlash(null), OFFSET_FLASH_MS);
    return () => window.clearTimeout(timer);
  }, [offsetFlash]);

  useEffect(() => {
    if (isNative || !('mediaSession' in navigator)) return;
    navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
  }, [isNative, playing]);

  useEffect(() => {
    if (isNative || !('mediaSession' in navigator)) return;

    const session = navigator.mediaSession;
    const metadata = new MediaMetadata({
      title: seriesTitle && seriesTitle !== title ? `${seriesTitle} — ${title}` : title,
      artist: seriesTitle ?? '',
      album: title,
      artwork: mediaArtwork ? [{ src: mediaArtwork, sizes: '500x750', type: 'image/jpeg' }] : [],
    });
    session.metadata = metadata;

    const seek = (target: number): void => {
      const video = videoRef.current;
      if (!video) return;
      const total = Number.isFinite(video.duration) ? video.duration : 0;
      video.currentTime = clamp(target, 0, total);
    };

    const handlers: [MediaSessionAction, MediaSessionActionHandler][] = [
      ['play', () => void videoRef.current?.play().catch(() => undefined)],
      ['pause', () => videoRef.current?.pause()],
      [
        'seekbackward',
        (details) => seek((videoRef.current?.currentTime ?? 0) - (details.seekOffset ?? 10)),
      ],
      [
        'seekforward',
        (details) => seek((videoRef.current?.currentTime ?? 0) + (details.seekOffset ?? 10)),
      ],
      [
        'seekto',
        (details) => {
          if (details.seekTime === undefined) return;
          seek(details.seekTime);
        },
      ],
      ['nexttrack', () => nextRef.current?.()],
      ['previoustrack', () => previousRef.current?.()],
    ];

    for (const [action, handler] of handlers) {
      try {
        session.setActionHandler(action, handler);
      } catch {
        // The shell does not support this action.
      }
    }

    return () => {
      for (const [action] of handlers) {
        try {
          session.setActionHandler(action, null);
        } catch {
          // Ignore unsupported actions during cleanup too.
        }
      }
      session.metadata = null;
    };
  }, [isNative, mediaArtwork, seriesTitle, title]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const enter = (): void => setPipActive(true);
    const leave = (): void => setPipActive(false);
    video.addEventListener('enterpictureinpicture', enter);
    video.addEventListener('leavepictureinpicture', leave);

    return () => {
      video.removeEventListener('enterpictureinpicture', enter);
      video.removeEventListener('leavepictureinpicture', leave);
      if (document.pictureInPictureElement === video) {
        void document.exitPictureInPicture().catch(() => undefined);
      }
    };
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    // A new stream (for example after switching servers) restarts at the same
    // position, so let `applyStart` run again once metadata arrives.
    startAppliedRef.current = false;
    levelsRef.current = [];
    autoHighestRef.current = false;
    setLevels([]);
    setQuality('auto');

    let disposed = false;
    let instance: Hls | null = null;
    let fatalSent = false;
    // Keep the language metadata while the new manifest loads, but drop the old
    // TextTrack references so stale cues can never be painted.
    setEmbeddedTracks((current) => current.map((track) => ({ ...track, textTrack: null })));

    const fail = (reason: string): void => {
      if (disposed || fatalSent) return;
      fatalSent = true;
      setFailed(true);
      setWaiting(false);
      fatalRef.current?.(reason, video.currentTime || 0);
    };

    const syncAudioTracks = (): void => {
      if (disposed || !instance) return;
      const tracks = instance.audioTracks ?? [];
      setAudioTracks(
        tracks.map((track, index) => ({
          index,
          label:
            track.name ||
            (track.lang ? track.lang.toUpperCase() : '') ||
            `${strings.title.audio} ${index + 1}`,
          lang: track.lang ?? '',
        })),
      );
      setAudioTrack(instance.audioTrack ?? 0);
    };

    // HLS.js creates its TextTracks a moment after announcing the subtitle
    // tracks, so the sync waits one task before reading them.
    const syncEmbeddedTracks = (): void => {
      if (disposed) return;
      window.setTimeout(() => {
        if (!disposed) setEmbeddedTracks(readEmbeddedTracks(video, instance));
      }, 0);
    };

    const format = streamFormat(stream);

    if (format === 'file') {
      failRef.current = fail;
      video.src = stream.url;
      video.load();
      return () => {
        video.removeAttribute('src');
        video.load();
      };
    }

    if (format === 'dash') {
      failRef.current = fail;
      let player: DashInstance | null = null;
      void (async () => {
        try {
          const dashjs = await import('dashjs');
          if (disposed) return;
          if (typeof MediaSource === 'undefined') {
            fail('unsupported');
            return;
          }

          player = dashjs.MediaPlayer().create() as DashInstance;
          dashRef.current = player;
          player.updateSettings({
            streaming: {
              text: { defaultEnabled: false },
              // Keep DASH from picking a 4K rung on a phone panel.
              abr: {
                limitBitrateByPortal: platform.kind === 'native',
                usePixelRatioInLimitBitrateByPortal: true,
              },
            },
          });
          player.on(dashjs.MediaPlayer.events.ERROR, () => fail('dash'));
          player.on(dashjs.MediaPlayer.events.STREAM_INITIALIZED, () => {
            if (disposed || !player) return;
            const bitrates =
              typeof player.getBitrateInfoListFor === 'function'
                ? player.getBitrateInfoListFor('video')
                : [];
            const mapped = bitrates.map((info) => ({
              index: info.qualityIndex,
              height: info.height || null,
              label: info.height
                ? `${info.height}p`
                : `${Math.round((info.bitrate || 0) / 1000)} kbps`,
              frameRate: null,
              bitrate: info.bitrate || null,
            }));
            levelsRef.current = mapped;
            setLevels(mapped);

            const saved = settingsRef.current.playerQuality;
            const preferredHeight =
              saved === 'auto'
                ? qualityHeightFromSetting(settingsRef.current.preferredQuality)
                : saved;
            if (preferredHeight !== null) {
              const index = closestLevel(mapped, preferredHeight);
              if (index !== null && typeof player.setQualityFor === 'function') {
                player.updateSettings({
                  streaming: { abr: { autoSwitchBitrate: { video: false } } },
                });
                player.setQualityFor('video', index);
                setQuality(index);
              }
            } else {
              const index = highestLevel(mapped);
              if (index !== null && typeof player.setQualityFor === 'function') {
                autoHighestRef.current = true;
                player.updateSettings({
                  streaming: { abr: { autoSwitchBitrate: { video: false } } },
                });
                player.setQualityFor('video', index);
                setQuality('auto');
              }
            }

            setReady(true);
            if (autoplayRef.current) {
              void video.play().catch(() => undefined);
            }
          });
          player.initialize(video, stream.url, autoplayRef.current);
        } catch {
          fail('dash');
        }
      })();

      return () => {
        disposed = true;
        dashRef.current = null;
        player?.reset();
        video.removeAttribute('src');
        video.load();
      };
    }

    void (async () => {
      try {
        const { default: HlsPlayer } = await import('hls.js');
        if (disposed) return;

        if (HlsPlayer.isSupported()) {
          instance = new HlsPlayer({
            // The transmuxer runs in a worker. It never performs network I/O,
            // so segment requests still use the shell's header bridge.
            ...playerHlsConfig({ native: platform.kind === 'native', workerPath: hlsWorkerPath }),
          });
          instance.subtitleDisplay = false;
          hlsRef.current = instance;
          let networkRetries = 0;
          let mediaRecoveries = 0;

          instance.on(HlsPlayer.Events.MANIFEST_PARSED, () => {
            if (disposed) return;
            const mapped = instance!.levels.map((level, index) => ({
              index,
              height: level.height || null,
              label: level.height
                ? `${level.height}p`
                : `${Math.round((level.bitrate || 0) / 1000)} kbps`,
              frameRate: level.frameRate || null,
              bitrate: level.bitrate || null,
            }));
            levelsRef.current = mapped;
            setLevels(mapped);

            const saved = settingsRef.current.playerQuality;
            const preferredHeight =
              saved === 'auto'
                ? qualityHeightFromSetting(settingsRef.current.preferredQuality)
                : saved;
            if (preferredHeight !== null) {
              const index = closestLevel(mapped, preferredHeight);
              if (index !== null) {
                instance!.currentLevel = index;
                setQuality(index);
              }
            } else {
              const index = highestLevel(mapped);
              if (index !== null) {
                autoHighestRef.current = true;
                instance!.currentLevel = index;
                setQuality('auto');
              }
            }

            syncAudioTracks();
            syncEmbeddedTracks();
            setReady(true);
            if (autoplayRef.current) {
              void video.play().catch(() => undefined);
            }
          });

          instance.on(HlsPlayer.Events.LEVEL_SWITCHED, () => {
            if (disposed) return;
            if (autoHighestRef.current) {
              setQuality('auto');
              return;
            }
            setQuality(instance!.autoLevelEnabled ? 'auto' : instance!.currentLevel);
          });

          instance.on(HlsPlayer.Events.AUDIO_TRACKS_UPDATED, syncAudioTracks);
          instance.on(HlsPlayer.Events.AUDIO_TRACK_SWITCHED, syncAudioTracks);
          instance.on(HlsPlayer.Events.SUBTITLE_TRACKS_UPDATED, syncEmbeddedTracks);
          instance.on(HlsPlayer.Events.SUBTITLE_TRACKS_CLEARED, () => {
            if (!disposed) setEmbeddedTracks([]);
          });

          instance.on(HlsPlayer.Events.ERROR, (_event, data) => {
            if (!data.fatal) return;
            if (data.type === HlsPlayer.ErrorTypes.MEDIA_ERROR) {
              if (mediaRecoveries < 2) {
                mediaRecoveries += 1;
                instance?.recoverMediaError();
                return;
              }
              fail(data.details ?? 'media');
              return;
            }
            if (data.type === HlsPlayer.ErrorTypes.NETWORK_ERROR && networkRetries < 2) {
              const delay = 1000 * 2 ** networkRetries;
              networkRetries += 1;
              window.setTimeout(() => {
                if (!disposed) instance?.startLoad();
              }, delay);
              return;
            }
            fail(data.details ?? 'hls');
          });

          instance.loadSource(stream.url);
          instance.attachMedia(video);
        } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
          failRef.current = fail;
          video.src = stream.url;
          video.load();
        } else {
          fail('unsupported');
        }
      } catch {
        fail('hls');
      }
    })();

    return () => {
      disposed = true;
      hlsRef.current = null;
      instance?.destroy();
      video.removeAttribute('src');
      video.load();
    };
  }, [platform.kind, stream]);

  // Native HLS (Safari) and text tracks added after metadata only appear on
  // `video.textTracks`; keep the embedded list in sync with those events.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const sync = (): void => setEmbeddedTracks(readEmbeddedTracks(video, hlsRef.current));
    sync();
    video.addEventListener('loadedmetadata', sync);
    const textTracks = video.textTracks as TextTrackList & {
      addEventListener?: (type: string, listener: () => void) => void;
      removeEventListener?: (type: string, listener: () => void) => void;
    };
    textTracks.addEventListener?.('addtrack', sync);
    textTracks.addEventListener?.('removetrack', sync);
    return () => {
      video.removeEventListener('loadedmetadata', sync);
      textTracks.removeEventListener?.('addtrack', sync);
      textTracks.removeEventListener?.('removetrack', sync);
    };
  }, [stream.url]);

  // The custom overlay renders the selected embedded track, so the native track
  // stays hidden to keep cues available without painting them twice.
  const activeEmbedded =
    subtitles.activeTrack?.source === 'embedded' ? subtitles.activeTrack : null;

  useEffect(() => {
    const hls = hlsRef.current;
    if (hls) {
      hls.subtitleDisplay = false;
      hls.subtitleTrack = activeEmbedded?.embeddedIndex ?? -1;
    }

    const video = videoRef.current;
    if (!video) return;
    for (const track of Array.from(video.textTracks)) {
      if (!isSubtitleTextTrack(track)) continue;
      const nextMode = track === activeEmbedded?.textTrack ? 'hidden' : 'disabled';
      if (track.mode !== nextMode) track.mode = nextMode;
    }
  }, [activeEmbedded?.embeddedIndex, activeEmbedded?.textTrack]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      // A modal player layer owns Escape and every media key while it is open.
      if (settingsOpen || subtitlesOpen || helpOpen || stillWatchingOpen || upNext !== 'idle') {
        return;
      }
      const target = event.target;
      const element = target instanceof HTMLElement ? target : null;
      if (
        element &&
        (element.isContentEditable ||
          element.closest('input, textarea, select, [contenteditable="true"]'))
      ) {
        return;
      }
      // Space and Enter belong to the focused control; everything else (F,
      // arrows, letters) still acts on playback.
      if (
        (event.key === ' ' || event.key === 'Enter') &&
        element?.closest('button, a, [role="button"]')
      ) {
        return;
      }
      switch (event.key) {
        case ' ':
        case 'k':
          event.preventDefault();
          togglePlay();
          break;
        case 'ArrowLeft':
          event.preventDefault();
          seekBy(event.shiftKey ? -30 : -10);
          break;
        case 'ArrowRight':
          event.preventDefault();
          seekBy(event.shiftKey ? 30 : 10);
          break;
        case 'j':
          event.preventDefault();
          seekBy(-10);
          break;
        case 'l':
          event.preventDefault();
          seekBy(10);
          break;
        case 'ArrowUp':
          event.preventDefault();
          if (event.shiftKey) {
            const next = Math.round(clamp(boostRef.current + 0.1, 1, 2) * 10) / 10;
            setBoost(next);
          } else {
            changeVolume(volume + 0.05);
          }
          break;
        case 'ArrowDown':
          event.preventDefault();
          if (event.shiftKey) {
            const next = Math.round(clamp(boostRef.current - 0.1, 1, 2) * 10) / 10;
            setBoost(next);
          } else {
            changeVolume(volume - 0.05);
          }
          break;
        case 'm':
          event.preventDefault();
          setMuted((value) => !value);
          break;
        case 'f':
          event.preventDefault();
          fullscreenRef.current();
          break;
        case '<':
        case '>': {
          event.preventDefault();
          const direction = event.key === '>' ? 1 : -1;
          const currentIndex = (SPEEDS as readonly number[]).indexOf(rate);
          const base = currentIndex === -1 ? SPEEDS.indexOf(1) : currentIndex;
          const nextIndex = clamp(base + direction, 0, SPEEDS.length - 1);
          setRate(SPEEDS[nextIndex] ?? 1);
          break;
        }
        case ',':
        case '.':
          if (playing) break;
          event.preventDefault();
          seekTo(playbackCurrentTime() + (event.key === '.' ? FRAME_SECONDS : -FRAME_SECONDS));
          break;
        case 'z':
        case 'Z':
        case 'x':
        case 'X': {
          event.preventDefault();
          const step = event.shiftKey ? SUBTITLE_OFFSET_LARGE_STEP_MS : SUBTITLE_OFFSET_STEP_MS;
          nudgeSubtitleOffset(event.key.toLowerCase() === 'x' ? step : -step);
          setOffsetFlash((value) => (value ?? 0) + 1);
          break;
        }
        case 's':
          if (event.ctrlKey || event.metaKey || event.altKey) break;
          event.preventDefault();
          syncSubtitle(playbackCurrentTime());
          break;
        case 'n':
          if (nextRef.current) {
            event.preventDefault();
            nextRef.current();
          }
          break;
        case 'p':
          if (previousRef.current) {
            event.preventDefault();
            previousRef.current();
          }
          break;
        case '[':
          event.preventDefault();
          if (event.shiftKey) clearLoop();
          else markLoopStart();
          break;
        case ']':
          event.preventDefault();
          markLoopEnd();
          break;
        case 'S':
          if (event.ctrlKey || event.metaKey || event.altKey) break;
          event.preventDefault();
          if (event.shiftKey) {
            setStatsOpen((value) => !value);
          } else {
            syncSubtitle(playbackCurrentTime());
          }
          break;
        case '?':
          event.preventDefault();
          setSettingsOpen(false);
          setSubtitlesOpen(false);
          setHelpOpen((value) => !value);
          break;
        default:
          if (/^\d$/.test(event.key)) {
            event.preventDefault();
            const duration = playbackDuration();
            const current = playbackCurrentTime();
            const target = (duration * Number(event.key)) / 10;
            seekTo(target, target - current);
          }
          break;
      }

      revealControls();
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    changeVolume,
    clearLoop,
    helpOpen,
    markLoopEnd,
    markLoopStart,
    nudgeSubtitleOffset,
    playbackCurrentTime,
    playbackDuration,
    settingsOpen,
    stillWatchingOpen,
    subtitlesOpen,
    syncSubtitle,
    playing,
    rate,
    revealControls,
    seekBy,
    seekTo,
    togglePlay,
    upNext,
    volume,
  ]);

  // Count down to the next episode while the end card is visible.
  useEffect(() => {
    if (upNext !== 'autoplay') return;
    if (countdown <= 0) {
      setUpNext('idle');
      nextRef.current?.();
      return;
    }
    const timer = window.setTimeout(() => setCountdown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [countdown, upNext]);

  // Layout cleanup runs before React detaches the video ref, so the closing
  // position is still readable. A passive effect would see `videoRef` null and
  // silently drop the last report. The native engine reports from its own
  // cleanup instead.
  useLayoutEffect(
    () => () => {
      if (!isNative) {
        const video = videoRef.current;
        if (video) report(video, true, true);
      }
      if (clickTimerRef.current !== null) window.clearTimeout(clickTimerRef.current);
      if (touchTapTimerRef.current !== null) window.clearTimeout(touchTapTimerRef.current);
    },
    // The report function is intentionally read once; the ref keeps it current.
    [isNative],
  );

  const applyStart = (video: HTMLVideoElement): void => {
    setReady(true);
    if (startAppliedRef.current) return;
    startAppliedRef.current = true;
    if (startAtSeconds > 0 && Number.isFinite(video.duration)) {
      video.currentTime = Math.min(startAtSeconds, Math.max(0, video.duration - 5));
    }
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLElement>): void => {
    if (event.pointerType === 'touch') return;
    if (!controlsVisible) wakeRevealAtRef.current = Date.now();
    revealControls();
  };

  // A single click toggles playback, but waiting briefly lets a double click
  // mean fullscreen instead of playing and pausing in between. When the chrome
  // was hidden, the first click only brings it back; the same is true for the
  // pointer movement that wakes it.
  const handleVideoClick = (): void => {
    const wasHidden = !controlsVisible;
    const recentlyWoke = Date.now() - wakeRevealAtRef.current < WAKE_CLICK_GRACE_MS;
    revealControls();
    if (suppressClickRef.current) {
      return;
    }
    if (wasHidden || recentlyWoke) {
      wakeRevealAtRef.current = 0;
      return;
    }
    if (clickTimerRef.current !== null) window.clearTimeout(clickTimerRef.current);
    clickTimerRef.current = window.setTimeout(() => {
      clickTimerRef.current = null;
      togglePlay();
    }, 220);
  };

  const handleVideoDoubleClick = (): void => {
    revealControls();
    if (suppressClickRef.current) return;
    if (clickTimerRef.current !== null) {
      window.clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
    }
    fullscreenRef.current();
  };

  const cancelTouchTap = (): void => {
    if (touchTapTimerRef.current !== null) {
      window.clearTimeout(touchTapTimerRef.current);
      touchTapTimerRef.current = null;
    }
  };

  const suppressNextClick = (): void => {
    suppressClickRef.current = true;
    window.setTimeout(() => {
      suppressClickRef.current = false;
    }, 500);
  };

  const onTouchStart = (event: React.PointerEvent<HTMLElement>): void => {
    if (event.pointerType !== 'touch') return;
    touchStartRef.current = { x: event.clientX, y: event.clientY, time: Date.now() };
  };

  const onTouchEnd = (event: React.PointerEvent<HTMLElement>): void => {
    if (event.pointerType !== 'touch') return;
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start) return;

    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;

    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;

    // Horizontal swipe seeks, vertical swipe on the right half changes volume.
    if (Math.abs(dx) > 60 && Math.abs(dy) < 40) {
      cancelTouchTap();
      suppressNextClick();
      seekBy(dx > 0 ? 10 : -10);
      return;
    }
    if (Math.abs(dy) > 60 && Math.abs(dx) < 50 && event.clientX > rect.left + rect.width / 2) {
      cancelTouchTap();
      suppressNextClick();
      changeVolume(volume + (dy > 0 ? -0.1 : 0.1));
      return;
    }

    if (Math.hypot(dx, dy) > 14) return;

    // A tap is delayed briefly so a second tap can be recognised as a seek.
    const now = Date.now();
    const last = lastTouchTapRef.current;
    suppressNextClick();
    const third = rect.width / 3;
    if (last && now - last.time < 280 && Math.abs(last.x - event.clientX) < third) {
      cancelTouchTap();
      lastTouchTapRef.current = null;
      revealControls();
      const offset = event.clientX - rect.left;
      if (offset < third) seekBy(-10);
      else if (offset > rect.width - third) seekBy(10);
      else fullscreenRef.current();
      return;
    }

    lastTouchTapRef.current = { x: event.clientX, time: now };
    cancelTouchTap();
    const wasHidden = !controlsVisible;
    touchTapTimerRef.current = window.setTimeout(() => {
      touchTapTimerRef.current = null;
      if (wasHidden) {
        revealControls();
        return;
      }
      revealControls();
      togglePlay();
    }, 280);
  };

  const togglePip = (): void => {
    if (isNative) return;
    const video = videoRef.current;
    if (!video) return;
    if (document.pictureInPictureElement) {
      void document.exitPictureInPicture().catch(() => undefined);
      return;
    }
    void video.requestPictureInPicture().catch(() => undefined);
  };

  const canPip =
    !isNative && typeof document !== 'undefined' && document.pictureInPictureEnabled === true;

  const chooseQuality = (next: PlayerQuality): void => {
    if (isNative) {
      // Native level indices are heights, so the menu value is the pin.
      nativeSetQuality(next === 'auto' ? 'auto' : next);
      updateRef.current({ playerQuality: next });
      return;
    }
    const top = highestLevel(levelsRef.current);
    const hls = hlsRef.current;
    if (hls) {
      if (next === 'auto' && top !== null) {
        autoHighestRef.current = true;
        hls.currentLevel = top;
      } else {
        autoHighestRef.current = false;
        hls.currentLevel = next === 'auto' ? -1 : next;
      }
    }
    const dash = dashRef.current;
    if (dash) {
      if (next === 'auto' && top !== null) {
        autoHighestRef.current = true;
        dash.updateSettings({
          streaming: { abr: { autoSwitchBitrate: { video: false } } },
        });
        if (typeof dash.setQualityFor === 'function') {
          dash.setQualityFor('video', top);
        }
      } else if (next === 'auto') {
        autoHighestRef.current = false;
        dash.updateSettings({
          streaming: { abr: { autoSwitchBitrate: { video: true } } },
        });
      } else {
        autoHighestRef.current = false;
        dash.updateSettings({
          streaming: { abr: { autoSwitchBitrate: { video: false } } },
        });
        if (typeof dash.setQualityFor === 'function') {
          dash.setQualityFor('video', next);
        }
      }
    }
    setQuality(next);

    if (next === 'auto') {
      updateRef.current({ playerQuality: 'auto' });
      return;
    }
    const height = levelsRef.current.find((level) => level.index === next)?.height;
    if (height) updateRef.current({ playerQuality: height });
  };

  const chooseAudio = (index: number): void => {
    if (isNative) {
      const track = native.state.audioTracks[index];
      if (track) nativeSetAudio(track.id);
      return;
    }
    const hls = hlsRef.current;
    if (hls) hls.audioTrack = index;
    setAudioTrack(index);
  };

  const saveScreenshot = (): void => {
    if (isNative) {
      toastError(strings.title.screenshotFailed);
      return;
    }
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      toastError(strings.title.screenshotFailed);
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext('2d');
    if (!context) {
      toastError(strings.title.screenshotFailed);
      return;
    }
    try {
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
    } catch {
      toastError(strings.title.screenshotFailed);
      return;
    }
    canvas.toBlob((blob) => {
      if (!blob) {
        toastError(strings.title.screenshotFailed);
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const safeTitle = title.replace(/[^\w.-]+/g, '-').slice(0, 60) || 'vela';
      link.href = url;
      link.download = `${safeTitle}-${Math.floor(video.currentTime || 0)}.png`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);
      toastSuccess(strings.title.screenshotSaved);
    }, 'image/png');
  };

  const showPlayOverlay =
    controlsVisible && ready && !playing && !waiting && !failed && upNext === 'idle';

  return (
    <div
      ref={containerRef}
      className={`vela-player group absolute inset-0 overflow-hidden ${
        isNative ? 'bg-transparent' : 'bg-media-deep'
      } ${controlsVisible ? '' : 'cursor-none'}`}
      data-native-ready={isNative ? String(ready) : undefined}
      data-native-waiting={isNative ? String(waiting) : undefined}
      data-native-playing={isNative ? String(playing) : undefined}
      data-native-controls={isNative ? String(controlsVisible) : undefined}
      onPointerMove={handlePointerMove}
      onFocusCapture={revealControls}
      onContextMenu={(event) => {
        event.preventDefault();
        revealControls();
      }}
    >
      {isNative ? (
        <div
          className="absolute inset-0"
          aria-hidden="true"
          data-native-gesture="true"
          onClick={handleVideoClick}
          onDoubleClick={handleVideoDoubleClick}
          onPointerDown={onTouchStart}
          onPointerUp={onTouchEnd}
        />
      ) : (
        <video
          ref={videoRef}
          className="h-full w-full bg-media-deep"
          style={{ objectFit: displayModeObjectFit(displayMode) }}
          playsInline
          preload="metadata"
          aria-label={title}
          onClick={handleVideoClick}
          onDoubleClick={handleVideoDoubleClick}
          onPointerDown={onTouchStart}
          onPointerUp={onTouchEnd}
          onError={() => {
            const video = videoRef.current;
            if (!video || (!video.getAttribute('src') && !hlsRef.current && !dashRef.current)) {
              return;
            }
            failRef.current('media');
          }}
          onLoadedMetadata={(event) => {
            applyStart(event.currentTarget);
            updateMediaPosition(event.currentTarget, true);
          }}
          onSeeked={(event) => updateMediaPosition(event.currentTarget, true)}
          onTimeUpdate={(event) => {
            const video = event.currentTarget;
            const a = loopARef.current;
            const b = loopBRef.current;
            if (a !== null && b !== null && b > a && video.currentTime >= b) {
              video.currentTime = a;
            }
            // The timeline and clock own their own time updates, so playback
            // does not re-render the whole player here.
            report(video);
            updateMediaPosition(video);
          }}
          onPlay={() => {
            setPlaying(true);
            setWaiting(false);
            void audioContextRef.current?.resume().catch(() => undefined);
          }}
          onPause={() => {
            setPlaying(false);
            const video = videoRef.current;
            if (video) {
              report(video, true);
              updateMediaPosition(video, true);
            }
          }}
          onWaiting={() => setWaiting(true)}
          onPlaying={() => {
            setWaiting(false);
            setPlaying(true);
          }}
          onCanPlay={() => setWaiting(false)}
          onVolumeChange={(event) => {
            setVolume(event.currentTarget.volume);
            setMuted(event.currentTarget.muted);
          }}
          onEnded={() => {
            setPlaying(false);
            setWaiting(false);
            const video = videoRef.current;
            if (video) {
              report(video, true);
              updateMediaPosition(video, true);
            }
            handleEnded();
          }}
        />
      )}

      <SubtitleOverlay
        clock={clock}
        track={subtitles.activeTrack}
        cues={subtitles.activeCues}
        offsetMs={subtitles.offsetMs}
        nativeCues={isNative ? native.cues : null}
        visible={!failed && upNext === 'idle' && !stillWatchingOpen && !helpOpen}
        liftPx={smallScreen && controlsVisible ? 156 : 0}
      />

      <p className="sr-only" role="status" aria-live="polite">
        {failed
          ? strings.title.playbackFailed
          : waiting
            ? strings.title.buffering
            : playing
              ? strings.title.statusPlaying
              : strings.title.statusPaused}
        {`, ${strings.subtitles.title}: ${
          subtitles.activeTrack
            ? subtitleLanguageLabel(subtitles.activeTrack.language)
            : strings.subtitles.off
        }`}
      </p>

      <p className="sr-only" role="status" aria-live="polite">
        {offsetFlash !== null
          ? `${strings.subtitles.offset} ${formatSubtitleOffset(subtitles.offsetMs)}`
          : ''}
      </p>

      <p className="sr-only" role="status" aria-live="polite">
        {syncNoticeText
          ? `${syncNoticeText.title}${syncNoticeText.detail ? `, ${syncNoticeText.detail}` : ''}`
          : ''}
      </p>

      {seekFlash || offsetFlash !== null || syncNoticeText ? (
        <div className="pointer-events-none absolute inset-0 z-player-chrome flex flex-col items-center justify-center gap-2">
          {seekFlash ? (
            <span className="rounded-full border border-media-border bg-media-scrim px-4 py-2 text-small font-medium tabular-nums text-media-ink-muted backdrop-blur">
              {seekFlash.delta > 0 ? '+' : '−'}
              {Math.abs(Math.round(seekFlash.delta))}s · {formatPlaybackTime(seekFlash.target)}
            </span>
          ) : null}
          {offsetFlash !== null ? (
            <span
              aria-hidden="true"
              className="flex items-center gap-2 rounded-full border border-media-border bg-media-scrim px-4 py-2 text-small font-medium tabular-nums text-media-ink-muted backdrop-blur"
            >
              <PlayerIcon
                icon={Captions}
                size={15}
                press="none"
                className="text-media-ink-faint"
              />
              <span className="font-normal text-media-ink-faint">{strings.subtitles.offset}</span>
              <span className="text-media-ink">{formatSubtitleOffset(subtitles.offsetMs)}</span>
            </span>
          ) : null}
          {syncNoticeText ? (
            <span className="flex max-w-[min(90vw,560px)] flex-col items-center gap-0.5 rounded-2xl border border-media-border bg-media-scrim px-4 py-2 text-center text-small backdrop-blur">
              <span className="flex items-center gap-2 font-medium text-media-ink">
                <PlayerIcon
                  icon={Captions}
                  size={15}
                  press="none"
                  className="text-media-ink-faint"
                />
                {syncNoticeText.title}
              </span>
              {syncNoticeText.detail ? (
                <span
                  dir="auto"
                  className="max-w-full truncate text-caption font-normal text-media-ink-faint"
                >
                  {syncNoticeText.detail}
                </span>
              ) : null}
            </span>
          ) : null}
        </div>
      ) : null}

      {statsOpen && stats ? (
        <div className="absolute left-3 top-3 z-player-chrome w-60 rounded-xl border border-media-border bg-media-scrim-strong p-3 text-small leading-5 text-media-ink-faint backdrop-blur">
          {[
            [strings.title.statsQuality, stats.quality],
            [strings.title.statsBandwidth, stats.bandwidth],
            [strings.title.statsBuffer, stats.buffer],
            [strings.title.statsDropped, stats.dropped],
            [strings.title.statsReady, String(stats.readyState)],
          ].map(([label, value]) => (
            <div key={label} className="flex items-baseline justify-between gap-3">
              <span className="shrink-0 text-media-ink-faint">{label}</span>
              <span className="truncate text-right tabular-nums text-media-ink-muted">{value}</span>
            </div>
          ))}
        </div>
      ) : null}

      {stillWatchingOpen ? (
        <div className="absolute inset-0 z-player-overlay grid place-items-center bg-media-scrim-strong p-6 text-center backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-media-border bg-media-raised/95 p-5 shadow-2xl">
            <p className="text-body-strong font-semibold text-media-ink">
              {strings.title.stillWatching}
            </p>
            <p className="mt-2 text-small leading-5 text-media-ink-faint">
              {strings.title.stillWatchingBody}
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setStillWatchingOpen(false);
                  onExtendWatch?.();
                  playPlayback();
                }}
                className="inline-flex h-control-md items-center rounded-full bg-media-ink px-4 text-small font-semibold text-media-surface hover:opacity-90"
              >
                {strings.title.continueWatching}
              </button>
              <button
                type="button"
                onClick={() => {
                  setStillWatchingOpen(false);
                  pausePlayback();
                  onDismiss?.();
                }}
                className="inline-flex h-control-md items-center rounded-full border border-media-border px-4 text-small text-media-ink-muted hover:bg-media-ink/10"
              >
                {strings.title.stopPlayback}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {(!ready || waiting) && !failed ? (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <span className="flex items-center gap-2 rounded-full border border-media-border bg-media-scrim px-3 py-1.5 text-small text-media-ink-muted backdrop-blur">
            <PlayerIcon icon={LoaderCircle} size={14} press="none" className="animate-spin" />
            {strings.title.buffering}
          </span>
        </div>
      ) : null}

      {!smallScreen && showPlayOverlay ? (
        <div
          aria-hidden="true"
          data-testid="player-paused-glyph"
          className="pointer-events-none absolute inset-0 z-raised grid place-items-center"
        >
          <span className="grid size-16 place-items-center rounded-full bg-media-scrim text-media-ink shadow-lg backdrop-blur">
            <PlayerPlayPause playing={false} size={28} className="ml-1" />
          </span>
        </div>
      ) : null}

      {failed ? (
        <div className="absolute inset-0 grid place-items-center bg-media-scrim-strong p-6 text-center">
          <div>
            <p className="text-body font-medium text-media-ink">{strings.title.playbackFailed}</p>
            <button
              type="button"
              onClick={() => {
                setFailed(false);
                setWaiting(true);
                if (isNative) {
                  setNativeAttempt((value) => value + 1);
                  return;
                }
                const video = videoRef.current;
                if (video) {
                  video.load();
                  void video.play().catch(() => undefined);
                }
              }}
              className="mt-3 inline-flex items-center gap-2 rounded-full border border-media-border-strong bg-media-ink/5 px-3 py-1.5 text-small text-media-ink-muted hover:bg-media-ink/10"
            >
              <PlayerIcon icon={RotateCcw} size={13} press="back" />
              {strings.title.playerRetry}
            </button>
          </div>
        </div>
      ) : null}

      {upNext !== 'idle' ? (
        <div className="absolute inset-0 z-raised grid place-items-center bg-media-scrim-strong p-6 text-center backdrop-blur-sm">
          <div className="w-full max-w-sm overflow-hidden rounded-2xl border border-media-border bg-media-raised/95 text-left shadow-2xl">
            {nextStillPath ? (
              <div className="aspect-video w-full overflow-hidden bg-media-scrim">
                <Artwork path={nextStillPath} alt="" size="w300" className="h-full w-full" />
              </div>
            ) : null}
            <div className="p-4">
              <p className="text-micro font-semibold tracking-[0.16em] text-media-ink-faint">
                {strings.title.upNext}
              </p>
              <p className="mt-1 truncate text-body font-medium text-media-ink">{nextLabel}</p>
              {upNext === 'autoplay' ? (
                <p className="mt-1 text-small text-media-ink-faint">
                  {strings.title.playingNextIn} {countdown}s
                </p>
              ) : null}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setUpNext('idle');
                    onNext?.();
                  }}
                  className="inline-flex h-control-md items-center gap-2 rounded-full bg-media-ink px-4 text-small font-semibold text-media-surface hover:opacity-90"
                >
                  <PlayerIcon icon={Play} size={14} fill="currentColor" />
                  {strings.title.playNext}
                </button>
                <button
                  type="button"
                  onClick={() => setUpNext('idle')}
                  className="inline-flex h-control-md items-center rounded-full border border-media-border px-4 text-small text-media-ink-muted hover:bg-media-ink/10"
                >
                  {strings.title.stayOnThisEpisode}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {smallScreen ? (
        <PlayerMobileDeck
          clock={clock}
          active={controlsVisible}
          playing={playing}
          title={title}
          seriesTitle={seriesTitle}
          onTogglePlay={togglePlay}
          onSeek={seekFromBar}
          onSeekBy={seekBy}
          onPrevious={onPrevious}
          onNext={onNext}
          loopA={loopA}
          loopB={loopB}
          subtitles={subtitles}
          quality={displayedQuality}
          levels={displayedLevels}
          onChooseQuality={chooseQuality}
          audioTracks={displayedAudioTracks}
          audioTrack={displayedAudioTrack}
          onChooseAudio={chooseAudio}
          displayMode={displayMode}
          onCycleDisplayMode={cycleDisplayMode}
          onHideControls={hideControls}
          onRotate={canRotate ? rotateScreen : undefined}
          landscape={landscape}
          rate={rate}
          onChooseRate={setRate}
          sleepDeadline={sleepDeadline ?? null}
          sleepAtEnd={sleepAtEnd ?? false}
          onSleepChange={onSleepChange}
          onSheetOpenChange={handleMobileSheet}
        />
      ) : (
        <PlayerControls
          clock={clock}
          active={controlsVisible}
          playing={playing}
          volume={volume}
          muted={muted}
          boost={boost}
          previousLabel={previousLabel}
          nextLabel={nextLabel}
          onPrevious={onPrevious}
          onNext={onNext}
          onTogglePlay={togglePlay}
          onToggleMute={() => setMuted((value) => !value)}
          onChangeVolume={changeVolume}
          onSeek={seekFromBar}
          subtitlesMenu={
            <PlayerSubtitlesPanel
              controller={subtitles}
              open={subtitlesOpen}
              onOpenChange={(next) => {
                setSubtitlesOpen(next);
                if (next) {
                  setSettingsOpen(false);
                  revealControls();
                }
              }}
              onSync={() => subtitles.syncAt(playbackCurrentTime())}
            />
          }
          settingsMenu={
            <PlayerSettingsMenu
              open={settingsOpen}
              onOpenChange={(next) => {
                setSettingsOpen(next);
                if (!next) setSettingsSubmenu(null);
                if (next) {
                  setSubtitlesOpen(false);
                  revealControls();
                }
              }}
              initialSubmenu={settingsSubmenu}
              quality={displayedQuality}
              levels={displayedLevels}
              onChooseQuality={chooseQuality}
              rate={rate}
              onChooseRate={setRate}
              audioTracks={displayedAudioTracks}
              audioTrack={displayedAudioTrack}
              onChooseAudio={chooseAudio}
              displayMode={displayMode}
              onChooseDisplayMode={(mode) => updateRef.current({ playerDisplayMode: mode })}
              sleepDeadline={sleepDeadline ?? null}
              sleepAtEnd={sleepAtEnd ?? false}
              onSleepChange={onSleepChange ?? (() => undefined)}
              canPip={canPip}
              pipActive={pipActive}
              onTogglePip={togglePip}
              statsOpen={statsOpen}
              onToggleStats={() => setStatsOpen((value) => !value)}
              canScreenshot={!isNative}
              onScreenshot={saveScreenshot}
              onOpenHelp={() => {
                setSettingsOpen(false);
                setSubtitlesOpen(false);
                revealControls();
                setHelpOpen(true);
              }}
            />
          }
          fullscreen={fullscreen}
          onToggleFullscreen={onToggleFullscreen}
          sleepRemaining={sleepRemaining}
          onOpenSleep={() => {
            setSettingsSubmenu('sleep');
            revealControls();
            setSettingsOpen(true);
          }}
          loopA={loopA}
          loopB={loopB}
          loopActive={loopA !== null && loopB !== null}
          onClearLoop={clearLoop}
        />
      )}

      {helpOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={strings.title.playerShortcuts}
          className="absolute inset-0 z-player-overlay grid place-items-center bg-media-scrim-strong p-5 backdrop-blur-sm"
        >
          <div className="w-full max-w-md overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--surface)]/95 shadow-[var(--shadow-pop)]">
            <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
              <p className="text-body font-semibold text-[var(--text)]">
                {strings.title.playerShortcuts}
              </p>
              <button
                type="button"
                aria-label={strings.actions.close}
                onClick={() => setHelpOpen(false)}
                className="grid size-8 place-items-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text)]"
              >
                <PlayerIcon icon={X} size={16} />
              </button>
            </div>
            <div className="grid max-h-[60vh] gap-3 overflow-y-auto px-4 py-3 text-small">
              {SHORTCUT_GROUPS.map((group) => (
                <section key={group.group}>
                  <p className="pb-1 text-micro font-semibold uppercase tracking-[0.12em] text-[var(--text-faint)]">
                    {strings.title.shortcutGroups[group.group]}
                  </p>
                  <div className="grid gap-2">
                    {group.rows.map((shortcut) => (
                      <div
                        key={`${shortcut.keys}-${shortcut.label}`}
                        className="grid grid-cols-[8rem_1fr] items-center gap-2"
                      >
                        <kbd className="rounded-md border border-[var(--border)] bg-[var(--surface-soft)] px-1.5 py-0.5 text-center font-mono text-micro text-[var(--text-muted)]">
                          {shortcut.keys}
                        </kbd>
                        <span className="text-[var(--text-muted)]">
                          {strings.title.shortcutLabels[shortcut.label]}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              ))}
            </div>
            <p className="border-t border-[var(--border)] px-4 py-2.5 text-small text-[var(--text-faint)]">
              {strings.title.shortcutHint}
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}


