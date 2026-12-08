import {
  AudioLines,
  Captions,
  Check,
  EyeOff,
  Gauge,
  LoaderCircle,
  Rotate3d,
  RotateCcw,
  RotateCw,
  Scaling,
  SkipBack,
  SkipForward,
  Timer,
} from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { PlayerIcon, PlayerIconFrame, PlayerPlayPause, PlayerStateIcon } from './player-motion';
import {
  formatSubtitleDownloads,
  SubtitleOffsetBar,
  SubtitleStyleControls,
  subtitleLanguageLabel,
  type SubtitleController,
} from '@/features/subtitles';
import { useBackHandler } from '@/lib/hooks/use-back-handler';
import { strings } from '@/lib/strings';
import { formatPlaybackTime } from '@/lib/playback/time';
import type { PlaybackClock as PlaybackClockSource } from '@/lib/playback/clock';
import { playerDisplayModeLabel, type PlayerDisplayMode } from '@/lib/playback/display-mode';
import { PlaybackClock, SeekBar } from './player-timeline';
import { useShortPlayer } from './use-small-player';

export interface MobileQualityLevel {
  index: number;
  label: string;
}

export interface MobileAudioTrack {
  index: number;
  label: string;
  lang: string;
}

export type MobileQuality = number | 'auto';

export type MobileDeckTab = 'captions' | 'quality' | 'audio' | 'speed' | 'sleep';

export interface PlayerMobileDeckProps {
  clock: PlaybackClockSource;
  active: boolean;
  playing: boolean;
  title: string;
  seriesTitle?: string | undefined;
  onTogglePlay: () => void;
  onSeek: (seconds: number) => void;
  onSeekBy: (delta: number) => void;
  onPrevious: (() => void) | undefined;
  onNext: (() => void) | undefined;
  loopA: number | null;
  loopB: number | null;
  subtitles: SubtitleController;
  quality: MobileQuality;
  levels: readonly MobileQualityLevel[];
  onChooseQuality: (quality: MobileQuality) => void;
  audioTracks: readonly MobileAudioTrack[];
  audioTrack: number;
  onChooseAudio: (index: number) => void;
  displayMode?: PlayerDisplayMode | undefined;
  onCycleDisplayMode?: (() => void) | undefined;
  onHideControls?: (() => void) | undefined;
  /** Present only when the shell can rotate the activity. */
  onRotate?: (() => void) | undefined;
  landscape?: boolean | undefined;
  rate: number;
  onChooseRate: (rate: number) => void;
  sleepDeadline: number | null;
  sleepAtEnd: boolean;
  onSleepChange: ((deadline: number | null, atEnd: boolean) => void) | undefined;
  onSheetOpenChange: (open: boolean) => void;
}

const DECK_CONTROL =
  'grid shrink-0 place-items-center rounded-full text-media-ink-muted transition-colors hover:bg-media-ink/10 hover:text-media-ink active:bg-media-ink/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-media-ink disabled:opacity-30';

const CHIP =
  'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-caption font-medium transition-colors';
const CHIP_IDLE =
  'border-media-border bg-media-ink/[0.05] text-media-ink-muted hover:bg-media-ink/10 hover:text-media-ink';
const CHIP_ACTIVE = 'border-media-ink/45 bg-media-ink/15 text-media-ink';

const SHEET_ROW =
  'flex w-full items-center gap-3 rounded-xl px-3 py-3 text-start transition-colors active:bg-media-ink/[0.06]';

function SpeedGlyph(): React.JSX.Element {
  return (
    <PlayerIconFrame>
      <svg viewBox="0 0 16 16" width={13} height={13} aria-hidden="true" fill="none">
        <path
          d="M3 12a6 6 0 1 1 10 0"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <path d="M8 9l3-2.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    </PlayerIconFrame>
  );
}

function XGlyph(): React.JSX.Element {
  return (
    <PlayerIconFrame>
      <svg viewBox="0 0 16 16" width={15} height={15} aria-hidden="true" fill="none">
        <path
          d="M3.5 3.5l9 9m0-9l-9 9"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
    </PlayerIconFrame>
  );
}

function SheetOption({
  label,
  detail,
  title,
  selected,
  onClick,
  trailing,
}: {
  label: string;
  detail?: string | undefined;
  title?: string | undefined;
  selected: boolean;
  onClick: () => void;
  trailing?: ReactNode;
}): React.JSX.Element {
  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={selected}
      title={title}
      onClick={onClick}
      className={`${SHEET_ROW} ${selected ? 'bg-media-ink/[0.07]' : 'hover:bg-media-ink/5'}`}
    >
      <span
        className={`grid size-5 shrink-0 place-items-center rounded-full border ${
          selected
            ? 'border-media-ink bg-media-ink text-media-surface'
            : 'border-media-border-strong'
        }`}
        aria-hidden="true"
      >
        {selected ? <PlayerIcon icon={Check} size={12} strokeWidth={3} press="none" pop /> : null}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-small font-medium text-media-ink">{label}</span>
        {detail ? (
          <span className="mt-0.5 block truncate text-caption text-media-ink-faint">{detail}</span>
        ) : null}
      </span>
      {trailing}
      {!selected ? <span className="size-5 shrink-0" aria-hidden="true" /> : null}
    </button>
  );
}

function SectionLabel({ children }: { children: ReactNode }): React.JSX.Element {
  return (
    <p className="px-3 pb-1 pt-4 text-micro font-semibold uppercase tracking-[0.16em] text-media-ink-faint">
      {children}
    </p>
  );
}

function CaptionsPanel({ subtitles }: { subtitles: SubtitleController }): React.JSX.Element {
  const {
    embeddedTracks,
    onlineTracks,
    activeTrack,
    status,
    searchError,
    loadingTrackId,
    syncedTrackIds,
    rejectActiveTrack,
  } = subtitles;

  const onlineMessage = (): ReactNode => {
    const rows = onlineTracks.map((track) => (
      <SheetOption
        key={track.id}
        label={subtitleLanguageLabel(track.language)}
        title={track.release ?? subtitleLanguageLabel(track.language)}
        detail={[
          track.release,
          track.source === 'opensubtitles'
            ? strings.subtitles.sourceOpenSubtitles
            : strings.subtitles.sourceWyzie,
          `${formatSubtitleDownloads(track.downloadCount)} ${strings.subtitles.downloads}`,
          track.hearingImpaired ? strings.subtitles.hearingImpaired : null,
          track.format?.toUpperCase() ?? null,
        ]
          .filter(Boolean)
          .join(' · ')}
        selected={activeTrack?.id === track.id}
        onClick={() => void subtitles.select(track.id)}
        trailing={
          loadingTrackId === track.id ? (
            <PlayerIcon
              icon={LoaderCircle}
              size={14}
              press="none"
              className="shrink-0 animate-spin text-media-ink-muted"
            />
          ) : syncedTrackIds.includes(track.id) ? (
            <span className="shrink-0 rounded-full bg-media-ink/10 px-1.5 py-0.5 text-micro font-semibold uppercase tracking-[0.08em] text-media-ink">
              {strings.subtitles.synced}
            </span>
          ) : undefined
        }
      />
    ));

    let note: ReactNode = null;
    if (status === 'unavailable') {
      note =
        onlineTracks.length === 0 ? (
          <p className="px-3 py-2 text-caption leading-5 text-media-ink-faint">
            {strings.subtitles.desktopOnly}
          </p>
        ) : null;
    } else if (status === 'no-key' || status === 'no-account') {
      note = (
        <div className="px-3 py-2">
          <p className="text-caption leading-5 text-media-ink-faint">
            {status === 'no-key' ? strings.subtitles.keyMissing : strings.subtitles.accountMissing}
          </p>
          <button
            type="button"
            onClick={subtitles.retry}
            className="mt-1.5 text-caption font-semibold text-media-ink"
          >
            {strings.subtitles.searchAgain}
          </button>
        </div>
      );
    } else if ((status === 'loading' || status === 'idle') && onlineTracks.length === 0) {
      note = (
        <p className="flex items-center gap-2 px-3 py-2 text-caption text-media-ink-faint">
          <PlayerIcon icon={LoaderCircle} size={13} press="none" className="animate-spin" />
          {strings.subtitles.searching}
        </p>
      );
    } else if (status === 'error') {
      note = (
        <div className="px-3 py-2">
          <p role="alert" className="text-caption leading-5 text-danger">
            {searchError ?? strings.subtitles.searchFailed}
          </p>
          <button
            type="button"
            onClick={subtitles.retry}
            className="mt-1.5 text-caption font-semibold text-media-ink"
          >
            {strings.subtitles.searchAgain}
          </button>
        </div>
      );
    } else if (status === 'ready' && onlineTracks.length === 0) {
      note = (
        <div className="px-3 py-2">
          <p className="text-caption leading-5 text-media-ink-faint">
            {strings.subtitles.noResults}
          </p>
          <button
            type="button"
            onClick={subtitles.retry}
            className="mt-1.5 text-caption font-semibold text-media-ink"
          >
            {strings.subtitles.searchAgain}
          </button>
        </div>
      );
    }

    return (
      <>
        {rows}
        {note}
      </>
    );
  };

  return (
    <div className="px-1 pb-2">
      <SectionLabel>{strings.subtitles.title}</SectionLabel>
      <SheetOption
        label={strings.subtitles.off}
        selected={activeTrack === null}
        onClick={() => void subtitles.select(null)}
      />

      {embeddedTracks.length > 0 ? (
        <>
          <SectionLabel>{strings.subtitles.inVideo}</SectionLabel>
          {embeddedTracks.map((track) => (
            <SheetOption
              key={track.id}
              label={subtitleLanguageLabel(track.language)}
              detail={`${strings.subtitles.sourceEmbedded}${
                track.forced ? ` · ${strings.subtitles.forced}` : ''
              }`}
              selected={activeTrack?.id === track.id}
              onClick={() => void subtitles.select(track.id)}
            />
          ))}
        </>
      ) : null}

      <SectionLabel>{strings.subtitles.online}</SectionLabel>
      {onlineMessage()}

      <div className="px-3 pb-2 pt-3">
        <button
          type="button"
          onClick={rejectActiveTrack}
          disabled={!activeTrack}
          className="flex h-10 w-full items-center justify-center gap-2 rounded-full border border-media-border bg-media-ink/5 text-caption font-medium text-media-ink-muted active:bg-media-ink/10 disabled:opacity-40"
        >
          <PlayerIcon icon={SkipForward} size={14} press="forward" />
          {strings.subtitles.tryNext}
        </button>
      </div>
    </div>
  );
}

function QualityPanel({
  quality,
  levels,
  onChooseQuality,
}: {
  quality: MobileQuality;
  levels: readonly MobileQualityLevel[];
  onChooseQuality: (quality: MobileQuality) => void;
}): React.JSX.Element {
  const sorted = [...levels].sort((a, b) => b.index - a.index);
  return (
    <div className="px-2 pb-2">
      <button
        type="button"
        aria-pressed={quality === 'auto'}
        onClick={() => onChooseQuality('auto')}
        className={`flex w-full items-center gap-3 rounded-xl border p-3 text-start ${
          quality === 'auto'
            ? 'border-media-ink bg-media-ink/[0.07]'
            : 'border-media-border bg-media-ink/[0.03]'
        }`}
      >
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-media-ink/10">
          <PlayerIcon icon={Gauge} size={18} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="text-body font-semibold">{strings.title.qualityAuto}</span>
          <span className="mt-0.5 block text-caption text-media-ink-faint">
            {strings.title.qualityAutoHint}
          </span>
        </span>
        {quality === 'auto' ? <PlayerIcon icon={Check} size={16} press="none" pop /> : null}
      </button>

      {sorted.length > 0 ? (
        <div className="mt-2 grid grid-cols-3 gap-2">
          {sorted.map((level) => {
            const selected = quality === level.index;
            return (
              <button
                key={level.index}
                type="button"
                aria-pressed={selected}
                onClick={() => onChooseQuality(level.index)}
                className={`relative flex min-h-16 flex-col items-start justify-center rounded-xl border px-2.5 py-2 text-start ${
                  selected
                    ? 'border-media-ink bg-media-ink/[0.07]'
                    : 'border-media-border bg-media-ink/[0.03]'
                }`}
              >
                <span className="text-body font-semibold tabular-nums">{level.label}</span>
                {selected ? (
                  <span className="absolute end-2 top-2 grid place-items-center">
                    <PlayerIcon icon={Check} size={13} press="none" pop />
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      ) : (
        <p className="px-3 py-4 text-caption text-media-ink-faint">{strings.title.qualityAuto}</p>
      )}
    </div>
  );
}

function AudioPanel({
  audioTracks,
  audioTrack,
  onChooseAudio,
}: {
  audioTracks: readonly MobileAudioTrack[];
  audioTrack: number;
  onChooseAudio: (index: number) => void;
}): React.JSX.Element {
  return (
    <div className="space-y-1 px-1 pb-2">
      {audioTracks.map((track) => (
        <SheetOption
          key={track.index}
          label={track.label}
          detail={track.lang ? track.lang.toUpperCase() : undefined}
          selected={audioTrack === track.index}
          onClick={() => onChooseAudio(track.index)}
        />
      ))}
    </div>
  );
}

function SpeedPanel({
  rate,
  onChooseRate,
}: {
  rate: number;
  onChooseRate: (rate: number) => void;
}): React.JSX.Element {
  const speeds = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;
  return (
    <div className="px-2 pb-2">
      <div className="grid grid-cols-3 gap-2">
        {speeds.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={rate === value}
            onClick={() => onChooseRate(value)}
            className={`flex h-14 items-center justify-center rounded-xl border text-body font-semibold tabular-nums ${
              rate === value
                ? 'border-media-ink bg-media-ink/[0.07]'
                : 'border-media-border bg-media-ink/[0.03]'
            }`}
          >
            {value === 1 ? strings.title.speed : `${value}×`}
          </button>
        ))}
      </div>
    </div>
  );
}

function SleepPanel({
  sleepDeadline,
  sleepAtEnd,
  onSleepChange,
}: {
  sleepDeadline: number | null;
  sleepAtEnd: boolean;
  onSleepChange: ((deadline: number | null, atEnd: boolean) => void) | undefined;
}): React.JSX.Element {
  const options = [
    { id: '15', label: strings.title.sleep15, minutes: 15 },
    { id: '30', label: strings.title.sleep30, minutes: 30 },
    { id: '45', label: strings.title.sleep45, minutes: 45 },
    { id: '60', label: strings.title.sleep60, minutes: 60 },
    { id: '90', label: strings.title.sleep90, minutes: 90 },
  ];
  const remainingMs = sleepDeadline ? Math.max(0, sleepDeadline - Date.now()) : null;

  return (
    <div className="px-1 pb-2">
      <SheetOption
        label={strings.title.sleepOff}
        selected={!sleepAtEnd && sleepDeadline === null}
        onClick={() => onSleepChange?.(null, false)}
      />
      {options.map((option) => (
        <SheetOption
          key={option.id}
          label={option.label}
          selected={false}
          onClick={() => onSleepChange?.(Date.now() + option.minutes * 60_000, false)}
        />
      ))}
      <SheetOption
        label={strings.title.sleepEndOfEpisode}
        selected={sleepAtEnd}
        onClick={() => onSleepChange?.(null, true)}
      />
      {remainingMs !== null ? (
        <p className="px-3 pt-2 text-caption tabular-nums text-media-ink-faint">
          {strings.title.sleepTimer} · {formatPlaybackTime(remainingMs / 1000)}
        </p>
      ) : null}
    </div>
  );
}

export function PlayerMobileDeck({
  clock,
  active,
  playing,
  title,
  seriesTitle,
  onTogglePlay,
  onSeek,
  onSeekBy,
  onPrevious,
  onNext,
  loopA,
  loopB,
  subtitles,
  quality,
  levels,
  onChooseQuality,
  audioTracks,
  audioTrack,
  onChooseAudio,
  displayMode = 'fit',
  onCycleDisplayMode,
  onHideControls,
  onRotate,
  landscape = false,
  rate,
  onChooseRate,
  sleepDeadline,
  sleepAtEnd,
  onSleepChange,
  onSheetOpenChange,
}: PlayerMobileDeckProps): React.JSX.Element {
  const [tab, setTab] = useState<MobileDeckTab | null>(null);
  const [captionView, setCaptionView] = useState<'tracks' | 'style'>('tracks');
  const shortScreen = useShortPlayer();
  const scrollRef = useRef<HTMLDivElement>(null);
  const onSheetOpenChangeRef = useRef(onSheetOpenChange);
  onSheetOpenChangeRef.current = onSheetOpenChange;

  // Tracks and Style share one scroller; without this, switching views keeps
  // the old offset and drops the next panel part-way down its first screen.
  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [captionView, tab]);

  const closeSheet = (): void => {
    setTab(null);
    onSheetOpenChange(false);
  };

  const openSheet = (next: MobileDeckTab): void => {
    setCaptionView('tracks');
    setTab(next);
    onSheetOpenChange(true);
  };

  // The deck sits above the player, so its sheet must consume back before the
  // player's own handler closes the whole surface.
  useBackHandler(tab !== null, closeSheet);

  useEffect(() => {
    if (!tab) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      setTab(null);
      onSheetOpenChange(false);
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [onSheetOpenChange, tab]);

  useEffect(() => () => onSheetOpenChangeRef.current(false), []);

  const activeCaption = subtitles.activeTrack;
  const captionCode = activeCaption
    ? activeCaption.language
      ? activeCaption.language.slice(0, 2).toUpperCase()
      : 'CC'
    : strings.subtitles.off;
  const qualityLevel = levels.find((level) => level.index === quality);
  const qualityLabel =
    quality === 'auto' ? strings.title.qualityAuto : (qualityLevel?.label ?? '—');
  const audio = audioTracks.find((track) => track.index === audioTrack);
  const audioCode = audio
    ? audio.lang
      ? audio.lang.slice(0, 2).toUpperCase()
      : audio.label.slice(0, 2)
    : '';
  const sleepActive = Boolean(sleepDeadline) || sleepAtEnd;
  const displayModeLabel = playerDisplayModeLabel(displayMode);

  const tabs: { id: MobileDeckTab; label: string; icon: React.JSX.Element }[] = [
    { id: 'captions', label: 'CC', icon: <PlayerIcon icon={Captions} size={15} /> },
    { id: 'quality', label: strings.title.quality, icon: <PlayerIcon icon={Gauge} size={15} /> },
    ...(audioTracks.length > 1
      ? [
          {
            id: 'audio' as const,
            label: strings.title.audio,
            icon: <PlayerIcon icon={AudioLines} size={15} />,
          },
        ]
      : []),
    { id: 'speed', label: strings.title.speed, icon: <SpeedGlyph /> },
    { id: 'sleep', label: strings.title.sleepShort, icon: <PlayerIcon icon={Timer} size={15} /> },
  ];

  return (
    <>
      <div
        inert={!active}
        className={`absolute inset-x-0 bottom-0 z-player-controls px-2.5 transition-opacity duration-[var(--dur-base)] ${
          active ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
        style={{ paddingBottom: 'calc(0.5rem + env(safe-area-inset-bottom, 0px))' }}
      >
        <div className="mx-auto w-full max-w-[560px] overflow-hidden rounded-[26px] border border-media-border bg-media-scrim-strong shadow-[var(--media-shadow)] backdrop-blur-2xl">
          <div className="px-3.5 pt-2.5">
            <div className="flex items-center justify-between gap-2">
              <PlaybackClock
                clock={clock}
                active={active}
                className="block select-none text-micro font-medium tabular-nums text-media-ink-faint"
              />
              <div className="flex shrink-0 items-center gap-0.5">
                {onRotate ? (
                  <button
                    type="button"
                    aria-label={
                      landscape ? strings.title.rotateToPortrait : strings.title.rotateToLandscape
                    }
                    data-testid="player-rotate"
                    onClick={onRotate}
                    className={`${DECK_CONTROL} size-8`}
                  >
                    <PlayerStateIcon
                      icon={Rotate3d}
                      size={16}
                      on={landscape}
                      onRotation={180}
                      press="rotate"
                    />
                  </button>
                ) : null}
                {onHideControls ? (
                  <button
                    type="button"
                    aria-label={strings.title.hideControls}
                    data-testid="player-hide-controls"
                    onClick={onHideControls}
                    className={`${DECK_CONTROL} size-8`}
                  >
                    <PlayerIcon icon={EyeOff} size={16} />
                  </button>
                ) : null}
              </div>
            </div>
            <SeekBar clock={clock} active={active} loopA={loopA} loopB={loopB} onSeek={onSeek} />

            <div className="mt-1 grid grid-cols-5 items-center justify-items-center">
              <button
                type="button"
                aria-label={strings.title.previousEpisode}
                disabled={!onPrevious}
                onClick={onPrevious}
                className={`${DECK_CONTROL} size-9`}
              >
                <PlayerIcon icon={SkipBack} size={18} press="back" />
              </button>
              <button
                type="button"
                aria-label={strings.title.shortcutLabels.seekBack}
                onClick={() => onSeekBy(-10)}
                className={`${DECK_CONTROL} size-10`}
              >
                <PlayerIcon icon={RotateCcw} size={20} press="back" />
              </button>
              <button
                type="button"
                aria-label={playing ? strings.title.pause : strings.title.play}
                onClick={onTogglePlay}
                className="grid size-[52px] place-items-center rounded-full bg-media-ink text-media-surface shadow-lg"
              >
                <PlayerPlayPause playing={playing} size={21} className="ms-0.5" />
              </button>
              <button
                type="button"
                aria-label={strings.title.shortcutLabels.seekForward}
                onClick={() => onSeekBy(10)}
                className={`${DECK_CONTROL} size-10`}
              >
                <PlayerIcon icon={RotateCw} size={20} press="forward" />
              </button>
              <button
                type="button"
                aria-label={strings.title.nextEpisode}
                disabled={!onNext}
                onClick={onNext}
                className={`${DECK_CONTROL} size-9`}
              >
                <PlayerIcon icon={SkipForward} size={18} press="forward" />
              </button>
            </div>
          </div>

          <div className="no-scrollbar mt-1 flex gap-1.5 overflow-x-auto px-3 pb-3 pt-2">
            <button
              type="button"
              aria-label={`${strings.subtitles.title}: ${captionCode}`}
              onClick={() => openSheet('captions')}
              className={`${CHIP} ${activeCaption ? CHIP_ACTIVE : CHIP_IDLE}`}
            >
              <PlayerIcon icon={Captions} size={13} />
              {captionCode}
            </button>
            <button
              type="button"
              aria-label={`${strings.title.quality}: ${qualityLabel}`}
              onClick={() => openSheet('quality')}
              className={`${CHIP} ${quality !== 'auto' ? CHIP_ACTIVE : CHIP_IDLE}`}
            >
              <PlayerIcon icon={Gauge} size={13} />
              {qualityLabel}
            </button>
            {onCycleDisplayMode ? (
              <button
                type="button"
                aria-label={`${strings.title.displayMode}: ${displayModeLabel}`}
                data-testid="player-display-mode"
                onClick={onCycleDisplayMode}
                className={`${CHIP} ${displayMode !== 'fit' ? CHIP_ACTIVE : CHIP_IDLE}`}
              >
                <PlayerIcon icon={Scaling} size={13} />
                {displayModeLabel}
              </button>
            ) : null}
            {audioTracks.length > 1 ? (
              <button
                type="button"
                aria-label={`${strings.title.audio}: ${audioCode}`}
                onClick={() => openSheet('audio')}
                className={`${CHIP} ${audioTrack !== 0 ? CHIP_ACTIVE : CHIP_IDLE}`}
              >
                <PlayerIcon icon={AudioLines} size={13} />
                {audioCode}
              </button>
            ) : null}
            <button
              type="button"
              aria-label={`${strings.title.speed}: ${rate}×`}
              onClick={() => openSheet('speed')}
              className={`${CHIP} ${rate !== 1 ? CHIP_ACTIVE : CHIP_IDLE}`}
            >
              <SpeedGlyph />
              {rate}×
            </button>
            <button
              type="button"
              aria-label={`${strings.title.sleepTimer}: ${
                sleepAtEnd
                  ? strings.title.sleepEndOfEpisode
                  : sleepDeadline
                    ? strings.title.sleepShort
                    : strings.title.sleepOff
              }`}
              onClick={() => openSheet('sleep')}
              className={`${CHIP} ${sleepActive ? CHIP_ACTIVE : CHIP_IDLE}`}
            >
              <PlayerIcon icon={Timer} size={13} />
              {sleepAtEnd || sleepDeadline ? strings.title.sleepShort : strings.title.sleepOff}
            </button>
          </div>
        </div>
      </div>

      {tab ? (
        <div className="absolute inset-0 z-player-overlay">
          <button
            type="button"
            aria-label={strings.actions.close}
            onClick={closeSheet}
            className="absolute inset-0 bg-media-scrim"
          />
          <section
            role="dialog"
            aria-modal="true"
            aria-label={strings.title.playback}
            className={`absolute inset-x-0 bottom-0 mx-auto flex w-full max-w-[560px] flex-col overflow-hidden rounded-t-[26px] border-t border-media-border bg-media-raised text-media-ink shadow-[0_-24px_60px_var(--media-scrim)] ${
              shortScreen ? 'max-h-full' : 'max-h-[86%]'
            }`}
          >
            <div className="flex shrink-0 justify-center pb-1 pt-2.5" aria-hidden="true">
              <span className="h-1 w-9 rounded-full bg-media-ink/25" />
            </div>
            {shortScreen ? null : (
              <div className="flex shrink-0 items-center justify-between px-4 pb-2 pt-1">
                <div className="min-w-0">
                  <p className="truncate text-micro font-semibold uppercase tracking-[0.16em] text-media-ink-faint">
                    {seriesTitle ?? title}
                  </p>
                  <h2 className="mt-0.5 text-h3 font-semibold">{strings.title.playback}</h2>
                </div>
                <button
                  type="button"
                  aria-label={strings.actions.close}
                  onClick={closeSheet}
                  className="grid size-9 shrink-0 place-items-center rounded-full border border-media-border bg-media-ink/[0.06] text-media-ink-muted"
                >
                  <XGlyph />
                </button>
              </div>
            )}

            <div className="flex shrink-0 gap-1 px-3 pb-3">
              {tabs.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  aria-pressed={tab === entry.id}
                  aria-label={entry.id === 'captions' ? strings.subtitles.title : entry.label}
                  onClick={() => {
                    setTab(entry.id);
                    setCaptionView('tracks');
                  }}
                  className={`inline-flex h-9 min-w-0 flex-1 basis-0 items-center justify-center gap-1 rounded-full border px-1 text-caption font-medium transition-colors ${
                    tab === entry.id
                      ? 'border-media-ink bg-media-ink text-media-surface'
                      : 'border-media-border bg-media-ink/[0.04] text-media-ink-muted'
                  }`}
                >
                  {entry.icon}
                  <span className="truncate">{entry.label}</span>
                </button>
              ))}
              {shortScreen ? (
                <button
                  type="button"
                  aria-label={strings.actions.close}
                  onClick={closeSheet}
                  className="grid size-9 shrink-0 place-items-center rounded-full border border-media-border bg-media-ink/[0.06] text-media-ink-muted"
                >
                  <XGlyph />
                </button>
              ) : null}
            </div>

            {tab === 'captions' ? (
              <div
                role="tablist"
                aria-label={strings.subtitles.title}
                className="mx-3 mb-2 grid shrink-0 grid-cols-2 gap-1 rounded-full border border-media-border bg-media-ink/[0.04] p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={captionView === 'tracks'}
                  onClick={() => setCaptionView('tracks')}
                  className={`grid h-8 place-items-center rounded-full text-caption font-semibold transition-colors ${
                    captionView === 'tracks'
                      ? 'bg-media-ink text-media-surface'
                      : 'text-media-ink-muted'
                  }`}
                >
                  {strings.subtitles.tracks}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={captionView === 'style'}
                  onClick={() => setCaptionView('style')}
                  className={`grid h-8 place-items-center rounded-full text-caption font-semibold transition-colors ${
                    captionView === 'style'
                      ? 'bg-media-ink text-media-surface'
                      : 'text-media-ink-muted'
                  }`}
                >
                  {strings.subtitles.style}
                </button>
              </div>
            ) : null}

            <div
              ref={scrollRef}
              data-caption-scroll
              className="min-h-0 flex-1 overflow-y-auto border-t border-media-border pb-4 pt-2"
            >
              {tab === 'captions' ? (
                captionView === 'style' ? (
                  <SubtitleStyleControls variant="mobile" />
                ) : (
                  <CaptionsPanel subtitles={subtitles} />
                )
              ) : null}
              {tab === 'quality' ? (
                <QualityPanel quality={quality} levels={levels} onChooseQuality={onChooseQuality} />
              ) : null}
              {tab === 'audio' ? (
                <AudioPanel
                  audioTracks={audioTracks}
                  audioTrack={audioTrack}
                  onChooseAudio={onChooseAudio}
                />
              ) : null}
              {tab === 'speed' ? <SpeedPanel rate={rate} onChooseRate={onChooseRate} /> : null}
              {tab === 'sleep' ? (
                <SleepPanel
                  sleepDeadline={sleepDeadline}
                  sleepAtEnd={sleepAtEnd}
                  onSleepChange={onSleepChange}
                />
              ) : null}
            </div>

            {tab === 'captions' ? (
              <div
                className="shrink-0 border-t border-media-border"
                style={
                  shortScreen
                    ? { paddingBottom: 'calc(0.5rem + env(safe-area-inset-bottom, 0px))' }
                    : undefined
                }
              >
                <SubtitleOffsetBar
                  controller={subtitles}
                  onSync={() => subtitles.syncAt(clock.read().current)}
                  variant="mobile"
                  compact={shortScreen}
                />
              </div>
            ) : null}

            {shortScreen ? null : (
              <div
                className="shrink-0 border-t border-media-border px-4 pt-3"
                style={{ paddingBottom: 'calc(0.5rem + env(safe-area-inset-bottom, 0px))' }}
              >
                <button
                  type="button"
                  onClick={closeSheet}
                  className="h-11 w-full rounded-full bg-media-ink text-small font-semibold text-media-surface transition-transform active:scale-[0.99]"
                >
                  {strings.actions.done}
                </button>
              </div>
            )}
          </section>
        </div>
      ) : null}
    </>
  );
}
