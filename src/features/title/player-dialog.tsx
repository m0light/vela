import * as DialogPrimitive from '@radix-ui/react-dialog';
import {
  ArrowLeft,
  ListVideo,
  Play,
  RotateCcw,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui';
import { imageUrl } from '@/lib/api/tmdb/images';
import type { ProgressRow } from '@/lib/db/types';
import { useBackHandler } from '@/lib/hooks/use-back-handler';
import { usePlatform } from '@/lib/platform/provider';
import { useSettings } from '@/lib/settings/use-settings';
import { strings } from '@/lib/strings';
import { findEpisodeNeighbors } from '@/lib/playback/episode-chain';
import { AUTO_SERVER, SERVER_OPTIONS, serverLabel, serverSlot } from '@/lib/playback/server-labels';
import { isAnimeSeries } from '@/lib/playback/request';
import { useProgressList } from '@/features/library/use-library';
import { normalizeEmbedHost, vidlinkEmbedUrl } from '@/lib/utils/vidlink';
import { NativePlayer } from './native-player';
import type { NativePlayerHandle } from './native-player';
import { PlayerIcon } from './player-motion';
import { PlayerStage } from './player-stage';
import { PlayerSidePanel } from './player-panel';
import { usePlaybackSession } from './use-playback-session';
import { useNativeProgress } from './use-native-progress';
import { usePlayerFullscreen } from './use-player-fullscreen';
import { useSmallPlayer } from './use-small-player';
import { formatRuntime } from './format';
import { sourceDisplay } from './player-source';
import {
  nativeRequestKey,
  type NativePlaybackRequest,
  type NativeSeries,
  type NativeSeriesEpisode,
} from './player-types';
import { buildSeasonEpisodes } from './series';
import { useSeasonEpisodes } from './use-title';

export type { NativePlaybackRequest, NativeSeries } from './player-types';
export { nativeRequestKey } from './player-types';

const PLAYER_SLOW_MS = 20_000;
/**
 * Resolution is normally a few seconds. After this long the stage starts
 * offering a way out instead of only saying "connecting".
 */
const NATIVE_SLOW_MS = 15_000;

/**
 * Full-bleed player. The video owns the screen; the chrome floats above it and
 * the episode drawer gives TV viewers a way to move through a season without
 * leaving playback.
 */
export function PlayerButton({
  src,
  title,
  server,
  label,
  ariaLabel,
  ambient,
  native,
  series,
  onStart,
  onEpisodeStart,
  autoOpen = false,
  variant = 'primary',
  iconOnly = false,
  className,
}: {
  src: string;
  title: string;
  server: string;
  label?: string;
  ariaLabel?: string;
  ambient?: string | null;
  /** Present when the title can be resolved and played with Vela's controls. */
  native?: NativePlaybackRequest | null;
  /** Present for series; powers the episode drawer. */
  series?: NativeSeries | null;
  onStart?: () => void;
  onEpisodeStart?: (request: NativePlaybackRequest) => void;
  /** Opens once for deep links such as a library Resume link. */
  autoOpen?: boolean;
  /** Episode rows use a quiet button; hero actions keep the primary fill. */
  variant?: 'primary' | 'secondary' | 'ghost';
  /** Icon-only rows still keep the action label as their accessible name. */
  iconOnly?: boolean;
  className?: string;
}): React.JSX.Element {
  const platform = usePlatform();
  const { settings, update } = useSettings();
  const smallScreen = useSmallPlayer();
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [panelOpen, setPanelOpen] = useState(
    () =>
      Boolean(series) &&
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(min-width: 1024px)').matches ?? false),
  );
  const [selection, setSelection] = useState<NativeSeriesEpisode | null>(null);
  const [panelSeason, setPanelSeason] = useState<number | null>(null);
  const [resumeAt, setResumeAt] = useState<number | null>(null);
  const [sleepDeadline, setSleepDeadline] = useState<number | null>(null);
  const [sleepAtEnd, setSleepAtEnd] = useState(false);
  const [nativeChromeVisible, setNativeChromeVisible] = useState(true);
  const [nativeSlow, setNativeSlow] = useState(false);
  const [headerHovered, setHeaderHovered] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);
  const nativePlayerRef = useRef<NativePlayerHandle>(null);
  const {
    fullscreen,
    enter: enterFullscreen,
    exit: exitFullscreen,
    toggle: toggleFullscreen,
  } = usePlayerFullscreen({ platform, elementRef: contentRef });
  const headerRef = useRef<HTMLElement>(null);
  const loadedRef = useRef(false);
  /** Last position the player reported, used when the server changes. */
  const lastPositionRef = useRef(0);
  const activeServer = normalizeEmbedHost(settings.preferredServer) || server;
  /** Slot the user pinned, or `auto` when the selector is in charge. */
  const preferredSlot = serverSlot(settings.preferredServer);

  const request = selection?.request ?? native ?? null;
  const playback = usePlaybackSession({ open, request, attempt });
  const playbackState = playback.state;
  const nativePhase = playbackState.phase;
  const nativeStream = playbackState.stream;
  const playingRequest = playbackState.playingRequest;
  const nativePlaying = nativePhase === 'playing' && nativeStream !== null;
  /** Every server plays in Vela's surface when the shell can authenticate it. */
  const nativeCapable = Boolean(platform.streams);
  const nativeUnavailable = nativeCapable && nativePhase === 'fallback';
  const effectiveSeason = request?.season;
  const effectiveEpisode = request?.episode;
  const currentKey = selection?.key ?? (native ? nativeRequestKey(native) : null);
  const seriesLabel =
    selection?.label ??
    series?.episodes.find((episode) => episode.key === currentKey)?.label ??
    null;
  const displayLabel = seriesLabel ?? title;
  const displaySeries = series?.title ?? title;

  const isSeries = Boolean(series) || request?.mediaType === 'tv' || native?.mediaType === 'tv';
  const tmdbId = request?.tmdbId ?? native?.tmdbId ?? 0;

  // Progress belongs to the request that produced the current stream. Using
  // the next selection here would misattribute the final report of the old
  // video when the drawer switches episodes.
  const nativeProgress = useNativeProgress({
    enabled: nativePlaying && playingRequest !== null,
    mediaType: playingRequest?.mediaType ?? 'movie',
    tmdbId: playingRequest?.tmdbId ?? 0,
    season: playingRequest?.season ?? 0,
    episode: playingRequest?.episode ?? 0,
  });

  const autoOpenedRef = useRef(false);
  useEffect(() => {
    if (!autoOpen || autoOpenedRef.current) return;
    autoOpenedRef.current = true;
    if (open) return;
    setOpen(true);
    onStart?.();
  }, [autoOpen, onStart, open]);
  // The drawer can browse every season without closing playback. Only the base
  // season arrives preloaded, so fetch on demand and reuse the query cache.
  const baseSeason = series?.seasonNumber ?? native?.season ?? null;
  const activeSeason = panelSeason ?? baseSeason;
  const fetchSeason =
    open && isSeries && activeSeason !== null && activeSeason !== baseSeason ? activeSeason : null;
  const seasonEpisodes = useSeasonEpisodes(tmdbId, fetchSeason, fetchSeason !== null);
  const progressList = useProgressList();

  const seasonProgress = useMemo(() => {
    const map = new Map<number, ProgressRow>();
    if (!isSeries || activeSeason === null) return map;
    for (const row of progressList.rows) {
      if (row.mediaType === 'tv' && row.tmdbId === tmdbId && row.season === activeSeason) {
        map.set(row.episode, row);
      }
    }
    return map;
  }, [progressList.rows, isSeries, activeSeason, tmdbId]);

  const drawerSeries = useMemo<NativeSeries | null>(() => {
    if (!series) return null;
    const options = series.seasons ?? [];
    const usingBase = activeSeason === baseSeason;
    const meta = options.find((item) => item.number === activeSeason);
    const episodes =
      usingBase || !request
        ? series.episodes
        : buildSeasonEpisodes({
            request,
            episodes: seasonEpisodes.data ?? [],
            progress: seasonProgress,
            seasons: series.seasons?.map((item) => ({
              seasonNumber: item.number,
              episodeCount: item.episodeCount,
            })),
          });
    return {
      ...series,
      seasons: options,
      episodes,
      seasonNumber: activeSeason ?? series.seasonNumber,
      seasonName: meta?.name ?? (usingBase ? series.seasonName : undefined),
      seasonOverview: meta?.overview ?? (usingBase ? series.seasonOverview : undefined),
    };
  }, [series, activeSeason, baseSeason, request, seasonEpisodes.data, seasonProgress]);

  const seasonLoading =
    fetchSeason !== null && (seasonEpisodes.isLoading || seasonEpisodes.isFetching);

  const effectiveSrc =
    selection && request
      ? (vidlinkEmbedUrl({
          tmdbId: request.tmdbId,
          mediaType: request.mediaType,
          season: request.season,
          episode: request.episode,
          autoplay: true,
          startAtSeconds: resumeAt ?? request.startAtSeconds,
          query: request.titles[0],
          host: activeServer,
        }) ?? src)
      : src;

  // On a phone the player is the full-screen surface. Android still frames it
  // with the status and navigation bars unless the shell hides them, so do it
  // with the player's lifetime rather than waiting for the header toggle,
  // which the mobile deck does not show.
  useEffect(() => {
    if (!open || platform.kind !== 'native' || platform.setFullscreen === undefined) return;
    enterFullscreen();
    return exitFullscreen;
  }, [enterFullscreen, exitFullscreen, open, platform]);

  useEffect(() => {
    if (open) return;
    setNativeChromeVisible(true);
    setHeaderHovered(false);
  }, [open]);

  useEffect(() => {
    if (!open || nativeCapable) return;
    loadedRef.current = false;
    setLoaded(false);
    setTimedOut(false);
    const timer = setTimeout(() => {
      if (!loadedRef.current) setTimedOut(true);
    }, PLAYER_SLOW_MS);
    return () => clearTimeout(timer);
  }, [open, attempt, nativeCapable]);

  // A fresh source (or episode) should show the loading state again.
  useEffect(() => {
    if (!open) return;
    setLoaded(false);
    setTimedOut(false);
  }, [effectiveSrc, open]);

  // Browser preview has no shell navigation guard, so warn before an embedded
  // ad can replace the whole app with its page.
  useEffect(() => {
    if (!open || platform.kind !== 'web') return;
    const guard = (event: BeforeUnloadEvent): void => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, [open, platform.kind]);

  const handleLoaded = (): void => {
    loadedRef.current = true;
    setLoaded(true);
    setTimedOut(false);
  };

  const handleNativeError = (_reason: string, positionSeconds: number): void => {
    lastPositionRef.current = positionSeconds;
    if (positionSeconds > 0) setResumeAt(positionSeconds);
    setLoaded(false);
    setTimedOut(false);
    playback.reportFatal();
  };

  const handleOpenChange = (next: boolean): void => {
    setOpen(next);
    if (!next) {
      setResumeAt(null);
      setSleepDeadline(null);
      setSleepAtEnd(false);
      exitFullscreen();
      setSelection(null);
      setPanelSeason(null);
      setPanelOpen(
        Boolean(series) &&
          typeof window !== 'undefined' &&
          (window.matchMedia?.('(min-width: 1024px)').matches ?? false),
      );
    }
  };

  // Back closes the drawer first, then the player. The underlying route is
  // untouched until both are gone.
  useBackHandler(open, () => {
    if (panelOpen) {
      setPanelOpen(false);
      return;
    }
    handleOpenChange(false);
  });

  const retry = (): void => {
    if (lastPositionRef.current > 0) setResumeAt(lastPositionRef.current);
    setLoaded(false);
    setTimedOut(false);
    playback.clearExclusions();
    setAttempt((value) => value + 1);
  };

  /** Restarts resolution on the chosen slot, keeping the current position. */
  const changeServer = (value: string): void => {
    if (value === preferredSlot) return;
    if (nativePhase === 'playing') setResumeAt(lastPositionRef.current);
    setLoaded(false);
    setTimedOut(false);
    playback.clearExclusions();
    update({ preferredServer: value });
    // `auto` can normalise to the same host as a pinned slot, so the settings
    // change alone is not a reliable signal to resolve again.
    setAttempt((current) => current + 1);
  };

  const selectEpisode = (episode: NativeSeriesEpisode): void => {
    // Clicking the episode that is already playing must not blank the player:
    // the request key will not change, so nothing would resolve it again.
    if (episode.key === currentKey) return;
    setSelection(episode);
    setResumeAt(null);
    lastPositionRef.current = 0;
    if (episode.request.season !== undefined) setPanelSeason(episode.request.season);
    onEpisodeStart?.(episode.request);
    setLoaded(false);
    setTimedOut(false);
  };

  // An anime series only searches the anime slots, so the drawer should not
  // offer servers the plan would ignore. Anime films keep the full list.
  const animeSeries = request !== null && isAnimeSeries(request);
  const serverChoices = animeSeries
    ? SERVER_OPTIONS.filter((option) => option.id === AUTO_SERVER || option.anime)
    : SERVER_OPTIONS;
  const serverChoice = serverChoices.some((option) => option.id === preferredSlot)
    ? preferredSlot
    : AUTO_SERVER;

  // A resolved stream is authoritative. Clear any loading overlay left behind
  // by a stale episode selection or server switch.
  useEffect(() => {
    if (!nativePlaying) return;
    loadedRef.current = true;
    setLoaded(true);
    setTimedOut(false);
  }, [nativePlaying]);

  // A slow resolve graduates from "connecting" to an offer to switch or leave.
  useEffect(() => {
    setNativeSlow(false);
    if (!open || !nativeCapable || nativePlaying || nativeUnavailable) return;
    const timer = window.setTimeout(() => setNativeSlow(true), NATIVE_SLOW_MS);
    return () => window.clearTimeout(timer);
  }, [attempt, nativeCapable, nativePhase, nativePlaying, nativeUnavailable, open]);

  const playbackMeta = series
    ? [
        effectiveSeason !== undefined ? `S${effectiveSeason}` : null,
        effectiveEpisode !== undefined ? `E${effectiveEpisode}` : null,
        seriesLabel,
      ]
        .filter(Boolean)
        .join(' · ')
    : strings.title.playback;

  // Use the effective slot, not the raw setting: an anime series filters
  // general providers out of the plan and the side panel, so the header must
  // not name one the resolver will never try.
  const headerSource = sourceDisplay({
    phase: nativePhase,
    laneProvider: playbackState.lane?.provider ?? null,
    preferredServer: serverChoice,
  });
  const headerMeta = isSeries
    ? playbackMeta
    : ([
        request?.year ?? native?.year ?? null,
        formatRuntime(request?.runtimeMinutes ?? native?.runtimeMinutes),
      ]
        .filter(Boolean)
        .join(' · ') || strings.title.playback);
  const panelLabel = isSeries ? strings.title.episodes : strings.title.playback;
  const mobileEyebrow =
    effectiveSeason !== undefined
      ? `S${effectiveSeason}${effectiveEpisode !== undefined ? ` · E${effectiveEpisode}` : ''}`
      : strings.title.playback;
  const mobileChromeButton =
    'grid size-10 shrink-0 place-items-center rounded-full border border-media-border bg-media-scrim text-media-ink backdrop-blur transition-colors active:bg-media-ink/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-media-ink';
  const chromeShown = !nativePlaying || nativeChromeVisible || headerHovered || panelOpen;
  const chromeTransition = settings.reduceMotion ? '' : 'transition-opacity duration-200';
  const chromeState = chromeShown ? 'opacity-100' : 'pointer-events-none opacity-0';

  // Never leave keyboard focus on an invisible control. The next key or
  // pointer move brings the header back.
  useEffect(() => {
    if (chromeShown) return;
    if (headerRef.current?.contains(document.activeElement)) {
      contentRef.current?.focus({ preventScroll: true });
    }
  }, [chromeShown]);

  // Native playback can auto-advance; feed it the neighbours from the drawer's
  // season so the up-next card and previous/next controls actually work.
  const drawerEpisodes = drawerSeries?.episodes ?? [];
  const { previous: previousEpisode, next: nextEpisode } = findEpisodeNeighbors(
    drawerEpisodes,
    currentKey ?? '',
  );

  return (
    <>
      <Button
        variant={variant}
        onClick={() => {
          // The hero can open before its season query settles, so decide the
          // drawer from the media type rather than waiting for `series`.
          setPanelOpen(
            isSeries &&
              typeof window !== 'undefined' &&
              (window.matchMedia?.('(min-width: 1024px)').matches ?? false),
          );
          setOpen(true);
          onStart?.();
        }}
        aria-label={
          ariaLabel ?? label ?? `${strings.title.playOn} ${serverLabel(settings.preferredServer)}`
        }
        className={className}
      >
        <Play size={17} aria-hidden="true" fill="currentColor" />
        {iconOnly
          ? null
          : (label ?? `${strings.title.playOn} ${serverLabel(settings.preferredServer)}`)}
      </Button>

      <DialogPrimitive.Root open={open} onOpenChange={handleOpenChange}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay
            className={`fixed inset-0 z-modal ${nativePlaying ? 'bg-transparent' : 'bg-media-deep'}`}
          />
          <DialogPrimitive.Content
            ref={contentRef}
            tabIndex={-1}
            onEscapeKeyDown={(event) => {
              // Layer order: player menus, then the drawer, then fullscreen.
              if (nativePlayerRef.current?.closeTopLayer()) {
                event.preventDefault();
                return;
              }
              if (panelOpen) {
                event.preventDefault();
                setPanelOpen(false);
                return;
              }
              if (fullscreen) {
                event.preventDefault();
                exitFullscreen();
              }
            }}
            className={`fixed inset-0 z-player overflow-hidden ${
              nativePlaying ? 'bg-transparent' : 'bg-media-deep'
            } text-media-ink focus:outline-none`}
          >
            <div className="absolute inset-0">
              {open ? (
                nativePlaying && nativeStream ? (
                  <NativePlayer
                    ref={nativePlayerRef}
                    stream={nativeStream}
                    title={displayLabel}
                    startAtSeconds={resumeAt ?? request?.startAtSeconds ?? 0}
                    autoplay
                    fullscreen={fullscreen}
                    onToggleFullscreen={toggleFullscreen}
                    chromePinned={panelOpen}
                    subtitleRequest={
                      playingRequest
                        ? {
                            tmdbId: playingRequest.tmdbId,
                            imdbId: playingRequest.imdbId ?? null,
                            mediaType: playingRequest.mediaType,
                            titles: playingRequest.titles,
                            year: playingRequest.year == null ? null : String(playingRequest.year),
                            season: playingRequest.season ?? null,
                            episode: playingRequest.episode ?? null,
                          }
                        : null
                    }
                    sourceKey={playbackState.lane?.key ?? nativeStream.lane ?? ''}
                    seriesTitle={series?.title}
                    mediaArtwork={ambient ? imageUrl(ambient, 'w500') : null}
                    previousLabel={previousEpisode?.label}
                    nextLabel={nextEpisode?.label}
                    nextStillPath={nextEpisode?.stillPath}
                    onPrevious={previousEpisode ? () => selectEpisode(previousEpisode) : undefined}
                    onNext={nextEpisode ? () => selectEpisode(nextEpisode) : undefined}
                    onProgress={(positionSeconds, durationSeconds, final) => {
                      lastPositionRef.current = positionSeconds;
                      nativeProgress(positionSeconds, durationSeconds, final);
                    }}
                    onFatalError={handleNativeError}
                    onDismiss={() => handleOpenChange(false)}
                    onControlsVisibilityChange={setNativeChromeVisible}
                    sleepDeadline={sleepDeadline}
                    sleepAtEnd={sleepAtEnd}
                    onSleepChange={(deadline, atEnd) => {
                      setSleepDeadline(deadline);
                      setSleepAtEnd(atEnd);
                    }}
                  />
                ) : nativeCapable ? (
                  // One surface for every server. The native player is the
                  // only renderer; resolving and failure states sit on the
                  // same dark stage instead of handing playback to an ad page.
                  <div className="absolute inset-0 bg-media-deep" />
                ) : (
                  <iframe
                    key={attempt}
                    src={effectiveSrc}
                    title={`${displayLabel} — ${strings.actions.play}`}
                    allow="autoplay *; encrypted-media; picture-in-picture; fullscreen *"
                    allowFullScreen
                    referrerPolicy="origin"
                    onLoad={handleLoaded}
                    className="h-full w-full border-0 bg-media-deep"
                  />
                )
              ) : null}
            </div>

            <div
              aria-hidden="true"
              className={`pointer-events-none absolute inset-x-0 top-0 z-raised h-36 media-scrim-top ${chromeTransition} ${chromeState}`}
            />

            <header
              ref={headerRef}
              inert={!chromeShown}
              className={`absolute inset-x-0 top-0 z-player-controls flex items-start gap-2 px-3 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top,0px))] sm:gap-3 sm:px-6 sm:pb-6 sm:pt-[calc(1.5rem+env(safe-area-inset-top,0px))] ${chromeTransition} ${chromeState}`}
              onPointerEnter={() => setHeaderHovered(true)}
              onPointerLeave={() => setHeaderHovered(false)}
            >
              {smallScreen ? (
                <>
                  <DialogPrimitive.Close asChild>
                    <button
                      type="button"
                      aria-label={strings.actions.close}
                      className={mobileChromeButton}
                    >
                      <PlayerIcon
                        icon={ArrowLeft}
                        size={18}
                        press="back"
                        className="rtl:rotate-180"
                      />
                    </button>
                  </DialogPrimitive.Close>

                  <div className="flex min-h-12 min-w-0 flex-1 items-center gap-2 rounded-full border border-media-border bg-media-scrim px-3 py-1.5 backdrop-blur">
                    <span className="shrink-0 text-micro font-semibold uppercase tracking-[0.1em] text-media-ink-faint">
                      {mobileEyebrow}
                    </span>
                    <span className="h-5 w-px shrink-0 bg-media-border" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <DialogPrimitive.Title className="block truncate text-caption font-medium text-media-ink">
                        {displayLabel}
                      </DialogPrimitive.Title>
                      <span className="flex min-w-0 items-center gap-1 text-caption text-media-ink-faint">
                        <span
                          className={`size-1.5 shrink-0 rounded-full ${
                            headerSource.state === 'playing'
                              ? 'bg-[var(--success)]'
                              : headerSource.state === 'failed'
                                ? 'bg-[var(--danger)]'
                                : 'bg-media-ink/50 motion-safe:animate-pulse'
                          }`}
                          aria-hidden="true"
                        />
                        <span className="truncate">
                          {headerSource.detail
                            ? `${headerSource.label} · ${headerSource.detail}`
                            : headerSource.label}
                        </span>
                      </span>
                    </div>
                    <DialogPrimitive.Description className="sr-only">
                      {headerMeta}
                    </DialogPrimitive.Description>
                  </div>

                  <button
                    type="button"
                    aria-label={panelLabel}
                    aria-expanded={panelOpen}
                    onClick={() => setPanelOpen((value) => !value)}
                    className={mobileChromeButton}
                  >
                    <PlayerIcon icon={ListVideo} size={17} />
                  </button>
                </>
              ) : (
                <>
                  <DialogPrimitive.Close asChild>
                    <button
                      type="button"
                      aria-label={strings.actions.close}
                      className="mt-0.5 grid size-control-md shrink-0 place-items-center rounded-full border border-media-border bg-media-scrim text-media-ink backdrop-blur transition-colors hover:bg-media-ink/15"
                    >
                      <PlayerIcon
                        icon={ArrowLeft}
                        size={18}
                        press="back"
                        className="rtl:rotate-180"
                      />
                    </button>
                  </DialogPrimitive.Close>

                  <div className="min-w-0 flex-1 pt-0.5">
                    <DialogPrimitive.Title className="truncate text-body-strong font-semibold text-media-ink sm:text-h3">
                      {displaySeries}
                    </DialogPrimitive.Title>
                    <DialogPrimitive.Description className="mt-0.5 truncate text-caption text-media-ink-faint">
                      {headerMeta}
                    </DialogPrimitive.Description>
                  </div>

                  <div className="flex items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      aria-label={`${strings.title.source}: ${headerSource.label}${
                        headerSource.detail ? ` — ${headerSource.detail}` : ''
                      }`}
                      title={headerSource.detail ?? undefined}
                      onClick={() => setPanelOpen(true)}
                      className="inline-flex min-h-9 max-w-56 flex-col items-start justify-center gap-0 rounded-full border border-media-border bg-media-scrim px-3 py-1 text-caption font-semibold text-media-ink-muted backdrop-blur transition-colors hover:bg-media-ink/10 hover:text-media-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-media-ink"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span
                          className={`size-1.5 shrink-0 rounded-full ${
                            headerSource.state === 'playing'
                              ? 'bg-[var(--success)]'
                              : headerSource.state === 'failed'
                                ? 'bg-[var(--danger)]'
                                : 'bg-media-ink/50 motion-safe:animate-pulse'
                          }`}
                          aria-hidden="true"
                        />
                        <span className="truncate">{headerSource.label}</span>
                      </span>
                      {headerSource.detail ? (
                        <span className="max-w-full truncate ps-3.5 text-micro font-normal leading-4 text-media-ink-faint">
                          {headerSource.detail}
                        </span>
                      ) : null}
                    </button>
                    <button
                      type="button"
                      aria-label={panelLabel}
                      aria-expanded={panelOpen}
                      onClick={() => setPanelOpen((value) => !value)}
                      className="inline-flex h-9 items-center gap-2 rounded-full border border-media-border bg-media-scrim px-3 text-caption font-semibold text-media-ink-muted backdrop-blur transition-colors hover:bg-media-ink/10 hover:text-media-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-media-ink"
                    >
                      <PlayerIcon icon={ListVideo} size={16} />
                      <span>{panelLabel}</span>
                    </button>
                  </div>
                </>
              )}
            </header>

            {open && nativeCapable && !nativePlaying ? (
              nativeUnavailable ? (
                <PlayerStage
                  mode="failed"
                  title={displaySeries}
                  episodeLabel={seriesLabel}
                  artworkUrl={ambient ? imageUrl(ambient, 'w500') : null}
                  sourceLabel={
                    headerSource.state === 'failed' && headerSource.detail
                      ? headerSource.label
                      : null
                  }
                  onRetry={retry}
                  onChooseSource={() => setPanelOpen(true)}
                  onBack={() => handleOpenChange(false)}
                />
              ) : (
                <PlayerStage
                  mode="resolving"
                  title={displaySeries}
                  episodeLabel={seriesLabel}
                  artworkUrl={ambient ? imageUrl(ambient, 'w500') : null}
                  sourceLabel={
                    headerSource.state === 'connecting' && headerSource.detail
                      ? headerSource.label
                      : null
                  }
                  slow={nativeSlow}
                  onCancel={() => handleOpenChange(false)}
                  onChooseSource={() => setPanelOpen(true)}
                />
              )
            ) : null}

            {!nativeCapable && timedOut && !loaded && !nativePlaying ? (
              <div className="absolute inset-0 z-player-overlay grid place-items-center bg-media-scrim p-6">
                <div className="w-full max-w-sm rounded-2xl border border-media-border bg-media-raised/95 p-5 text-center shadow-2xl">
                  <p className="text-small text-media-ink-muted">{strings.title.playerSlow}</p>
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    <Button size="sm" variant="secondary" onClick={retry}>
                      <PlayerIcon icon={RotateCcw} size={14} press="back" />{' '}
                      {strings.title.playerRetry}
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => void platform.openExternal(effectiveSrc)}
                    >
                      {strings.actions.openInBrowser}
                    </Button>
                  </div>
                </div>
              </div>
            ) : null}

            {panelOpen ? (
              <PlayerSidePanel
                title={displayLabel}
                series={drawerSeries}
                currentKey={currentKey}
                server={serverChoice}
                servers={serverChoices}
                onServerChange={changeServer}
                onSeasonChange={setPanelSeason}
                loading={seasonLoading}
                onSelectEpisode={series ? selectEpisode : undefined}
                onClose={() => setPanelOpen(false)}
                onOpenExternal={() => void platform.openExternal(effectiveSrc)}
                activeServerLabel={
                  playbackState.lane ? serverLabel(playbackState.lane.provider) : null
                }
                switching={nativePhase === 'resolving'}
              />
            ) : null}
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </>
  );
}
