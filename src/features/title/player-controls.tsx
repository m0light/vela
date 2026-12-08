import {
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Repeat2,
  SkipBack,
  SkipForward,
  Timer,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Tooltip } from '@/components/ui';
import { formatPlaybackTime } from '@/lib/playback/time';
import type { PlaybackClock } from '@/lib/playback/clock';
import { strings } from '@/lib/strings';
import { playerIconButton, playerPrimaryButton } from './player-chrome';
import { PlaybackClock as ClockReadout, SeekBar } from './player-timeline';

export interface PlayerControlsProps {
  clock: PlaybackClock;
  active: boolean;
  playing: boolean;
  volume: number;
  muted: boolean;
  boost: number;
  previousLabel?: string | undefined;
  nextLabel?: string | undefined;
  onPrevious?: (() => void) | undefined;
  onNext?: (() => void) | undefined;
  onTogglePlay: () => void;
  onToggleMute: () => void;
  onChangeVolume: (value: number) => void;
  onSeek: (target: number) => void;
  subtitlesMenu: React.ReactNode;
  settingsMenu: React.ReactNode;
  fullscreen: boolean;
  onToggleFullscreen: () => void;
  sleepRemaining: number | null;
  onOpenSleep: () => void;
  loopA: number | null;
  loopB: number | null;
  loopActive: boolean;
  onClearLoop: () => void;
}

export function PlayerControls({
  clock,
  active,
  playing,
  volume,
  muted,
  boost,
  previousLabel,
  nextLabel,
  onPrevious,
  onNext,
  onTogglePlay,
  onToggleMute,
  onChangeVolume,
  onSeek,
  subtitlesMenu,
  settingsMenu,
  fullscreen,
  onToggleFullscreen,
  sleepRemaining,
  onOpenSleep,
  loopA,
  loopB,
  loopActive,
  onClearLoop,
}: PlayerControlsProps): React.JSX.Element {
  const shownVolume = muted ? 0 : volume;

  return (
    <div
      inert={!active}
      className={`absolute inset-x-0 bottom-0 media-scrim-bottom px-3 pb-[calc(0.625rem+env(safe-area-inset-bottom,0px))] pt-12 transition-opacity duration-[var(--dur-base)] ${
        active ? 'opacity-100' : 'pointer-events-none opacity-0'
      }`}
    >
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <SeekBar
            clock={clock}
            active={active}
            loopA={loopA}
            loopB={loopB}
            onSeek={onSeek}
            variant="desktop"
          />
        </div>
        <ClockReadout
          clock={clock}
          active={active}
          className="shrink-0 select-none text-caption tabular-nums text-media-ink-muted"
        />
      </div>

      <div className="mt-1.5 flex items-center gap-1.5">
        {onPrevious ? (
          <Tooltip content={previousLabel ?? strings.title.previousEpisode}>
            <button
              type="button"
              aria-label={strings.title.previousEpisode}
              title={previousLabel}
              onClick={onPrevious}
              className={playerIconButton}
            >
              <SkipBack size={17} aria-hidden="true" />
            </button>
          </Tooltip>
        ) : null}

        <Tooltip content={playing ? strings.title.pause : strings.title.play}>
          <button
            type="button"
            aria-label={playing ? strings.title.pause : strings.title.play}
            onClick={onTogglePlay}
            className={playerPrimaryButton}
          >
            {playing ? (
              <Pause size={19} aria-hidden="true" fill="currentColor" />
            ) : (
              <Play size={19} aria-hidden="true" fill="currentColor" className="translate-x-px" />
            )}
          </button>
        </Tooltip>

        {onNext ? (
          <Tooltip content={nextLabel ?? strings.title.nextEpisode}>
            <button
              type="button"
              aria-label={strings.title.nextEpisode}
              title={nextLabel}
              onClick={onNext}
              className={playerIconButton}
            >
              <SkipForward size={17} aria-hidden="true" />
            </button>
          </Tooltip>
        ) : null}

        <div className="ml-1 flex items-center gap-1">
          <Tooltip content={muted || volume === 0 ? strings.title.unmute : strings.title.mute}>
            <button
              type="button"
              aria-label={muted || volume === 0 ? strings.title.unmute : strings.title.mute}
              onClick={onToggleMute}
              className={playerIconButton}
            >
              {muted || volume === 0 ? (
                <VolumeX size={18} aria-hidden="true" />
              ) : (
                <Volume2 size={18} aria-hidden="true" />
              )}
            </button>
          </Tooltip>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={shownVolume}
            aria-label={strings.title.volume}
            aria-valuetext={`${Math.round(shownVolume * 100)}%`}
            onChange={(event) => onChangeVolume(Number(event.target.value))}
            className="h-1 w-24 cursor-pointer appearance-none rounded-full accent-[var(--media-ink)]"
            style={{
              background: `linear-gradient(to right, var(--media-ink) ${shownVolume * 100}%, var(--media-track) ${shownVolume * 100}%)`,
            }}
          />
        </div>

        {boost > 1 ? (
          <span
            title={strings.title.volumeBoostTooltip}
            className="select-none rounded-full border border-media-border-strong px-2 py-0.5 text-caption tabular-nums text-media-ink-faint"
          >
            {Math.round(boost * 100)}%
          </span>
        ) : null}

        {sleepRemaining !== null && sleepRemaining > 0 ? (
          <button
            type="button"
            onClick={onOpenSleep}
            title={strings.title.sleepTimer}
            className="inline-flex h-7 items-center gap-1.5 rounded-full border border-media-border-strong px-2 text-caption tabular-nums text-media-ink-muted transition-colors hover:bg-media-ink/10 hover:text-media-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-media-ink"
          >
            <Timer size={12} aria-hidden="true" />
            {formatPlaybackTime(sleepRemaining)}
          </button>
        ) : null}

        {loopActive ? (
          <button
            type="button"
            onClick={onClearLoop}
            title={strings.title.loopClear}
            className="inline-flex h-7 items-center gap-1.5 rounded-full border border-media-border-strong px-2 text-caption font-semibold text-media-ink-muted transition-colors hover:bg-media-ink/10 hover:text-media-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-media-ink"
          >
            <Repeat2 size={12} aria-hidden="true" />
            {strings.title.loopActive}
          </button>
        ) : null}

        <div className="ml-auto flex items-center gap-1">
          {subtitlesMenu}
          {settingsMenu}
          <Tooltip content={fullscreen ? strings.actions.exitFullscreen : strings.actions.fullscreen}>
            <button
              type="button"
              aria-label={
                fullscreen ? strings.actions.exitFullscreen : strings.actions.fullscreen
              }
              onClick={onToggleFullscreen}
              className={playerIconButton}
            >
              {fullscreen ? (
                <Minimize2 size={18} aria-hidden="true" />
              ) : (
                <Maximize2 size={18} aria-hidden="true" />
              )}
            </button>
          </Tooltip>
        </div>
      </div>
    </div>
  );
}
