import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import {
  Activity,
  AudioLines,
  Check,
  ChevronRight,
  Gauge,
  PictureInPicture2,
  Scaling,
  Settings2,
  Timer,
} from 'lucide-react';
import { formatPlaybackTime } from '@/lib/playback/time';
import {
  PLAYER_DISPLAY_MODES,
  playerDisplayModeLabel,
  type PlayerDisplayMode,
} from '@/lib/playback/display-mode';
import { appLanguageDirection } from '@/lib/i18n';
import { useSettings } from '@/lib/settings/use-settings';
import { strings } from '@/lib/strings';
import { playerMenuRow, playerPopoverPanel, playerTextButton } from './player-chrome';
import { PlayerIcon, PlayerStateIcon } from './player-motion';
import type { AudioOption, PlayerQuality, QualityLevel } from './player-types';

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;
const DISPLAY_HINTS: Record<PlayerDisplayMode, string> = {
  fit: strings.title.displayFitHint,
  fill: strings.title.displayFillHint,
  zoom: strings.title.displayZoomHint,
};

export interface PlayerSettingsMenuProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialSubmenu?: 'quality' | 'audio' | 'speed' | 'display' | 'sleep' | null | undefined;
  quality: PlayerQuality;
  levels: readonly QualityLevel[];
  onChooseQuality: (value: PlayerQuality) => void;
  rate: number;
  onChooseRate: (value: number) => void;
  audioTracks: readonly AudioOption[];
  audioTrack: number;
  onChooseAudio: (index: number) => void;
  displayMode: PlayerDisplayMode;
  onChooseDisplayMode: (mode: PlayerDisplayMode) => void;
  sleepDeadline: number | null;
  sleepAtEnd: boolean;
  onSleepChange: (deadline: number | null, atEnd: boolean) => void;
  canPip: boolean;
  pipActive: boolean;
  onTogglePip: () => void;
  statsOpen: boolean;
  onToggleStats: () => void;
  canScreenshot: boolean;
  onScreenshot: () => void;
  onOpenHelp: () => void;
}

function sleepOptions(): readonly { minutes: number; label: string }[] {
  return [
    { minutes: 15, label: strings.title.sleep15 },
    { minutes: 30, label: strings.title.sleep30 },
    { minutes: 45, label: strings.title.sleep45 },
    { minutes: 60, label: strings.title.sleep60 },
    { minutes: 90, label: strings.title.sleep90 },
  ];
}

function qualityLabel(value: PlayerQuality): string {
  return value === 'auto' ? strings.title.qualityAuto : `${value}p`;
}

function SubTrigger({
  label,
  value,
  icon,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
}): React.JSX.Element {
  return (
    <DropdownMenu.SubTrigger className={`${playerMenuRow} justify-between`}>
      <span className="flex min-w-0 items-center gap-2">
        <span className="text-media-ink-faint" aria-hidden="true">
          {icon}
        </span>
        <span className="truncate">{label}</span>
      </span>
      <span className="flex shrink-0 items-center gap-1.5 text-caption text-media-ink-faint">
        {value}
        <PlayerIcon icon={ChevronRight} size={13} press="none" className="rtl:rotate-180" />
      </span>
    </DropdownMenu.SubTrigger>
  );
}

function Choice({
  value,
  children,
}: {
  value: string;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <DropdownMenu.RadioItem value={value} className={playerMenuRow}>
      <DropdownMenu.ItemIndicator>
        <PlayerIcon icon={Check} size={13} press="none" pop className="shrink-0 text-media-ink" />
      </DropdownMenu.ItemIndicator>
      <span className="min-w-0 flex-1">{children}</span>
    </DropdownMenu.RadioItem>
  );
}

export function PlayerSettingsMenu({
  open,
  onOpenChange,
  initialSubmenu,
  quality,
  levels,
  onChooseQuality,
  rate,
  onChooseRate,
  audioTracks,
  audioTrack,
  onChooseAudio,
  displayMode,
  onChooseDisplayMode,
  sleepDeadline,
  sleepAtEnd,
  onSleepChange,
  canPip,
  pipActive,
  onTogglePip,
  statsOpen,
  onToggleStats,
  canScreenshot,
  onScreenshot,
  onOpenHelp,
}: PlayerSettingsMenuProps): React.JSX.Element {
  const { settings } = useSettings();
  const currentAudio = audioTracks.find((track) => track.index === audioTrack);
  const sleepValue = sleepAtEnd
    ? strings.title.sleepEndOfEpisode
    : sleepDeadline && sleepDeadline > Date.now()
      ? formatPlaybackTime(Math.ceil((sleepDeadline - Date.now()) / 1000))
      : strings.title.sleepOff;

  return (
    <DropdownMenu.Root
      open={open}
      onOpenChange={onOpenChange}
      dir={appLanguageDirection(settings.appLanguage)}
      modal={false}
    >
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          aria-label={strings.nav.settings}
          aria-expanded={open}
          className={playerTextButton}
        >
          <PlayerStateIcon icon={Settings2} size={17} on={open} onRotation={90} press="gear" />
          <span className="hidden lg:inline">{strings.nav.settings}</span>
        </button>
      </DropdownMenu.Trigger>

      <DropdownMenu.Content
        side="top"
        align="end"
        sideOffset={10}
        className={`${playerPopoverPanel} z-tooltip w-72`}
      >
        <DropdownMenu.Sub defaultOpen={initialSubmenu === 'quality'}>
          <SubTrigger
            label={strings.title.quality}
            value={qualityLabel(quality)}
            icon={<PlayerIcon icon={Gauge} size={15} />}
          />
          <DropdownMenu.SubContent className={`${playerPopoverPanel} z-tooltip w-60`}>
            <DropdownMenu.RadioGroup
              value={quality === 'auto' ? 'auto' : String(quality)}
              onValueChange={(value) => onChooseQuality(value === 'auto' ? 'auto' : Number(value))}
            >
              <Choice value="auto">
                {strings.title.qualityAuto}
                <span className="block text-caption text-media-ink-faint">
                  {strings.title.qualityAutoHint}
                </span>
              </Choice>
              {levels.map((level) => (
                <Choice key={String(level.index)} value={String(level.index)}>
                  {level.label}
                </Choice>
              ))}
            </DropdownMenu.RadioGroup>
          </DropdownMenu.SubContent>
        </DropdownMenu.Sub>

        <DropdownMenu.Sub defaultOpen={initialSubmenu === 'speed'}>
          <SubTrigger
            label={strings.title.speed}
            value={`${rate}×`}
            icon={<span className="text-caption font-semibold tabular-nums">×</span>}
          />
          <DropdownMenu.SubContent className={`${playerPopoverPanel} z-tooltip w-56`}>
            <DropdownMenu.RadioGroup
              value={String(rate)}
              onValueChange={(value) => onChooseRate(Number(value))}
            >
              {SPEEDS.map((value) => (
                <Choice key={value} value={String(value)}>
                  {value === 1 ? 'Normal' : `${value}×`}
                </Choice>
              ))}
            </DropdownMenu.RadioGroup>
          </DropdownMenu.SubContent>
        </DropdownMenu.Sub>

        {audioTracks.length > 1 ? (
          <DropdownMenu.Sub defaultOpen={initialSubmenu === 'audio'}>
            <SubTrigger
              label={strings.title.audio}
              value={currentAudio?.lang ? currentAudio.lang.toUpperCase() : (currentAudio?.label ?? '')}
              icon={<PlayerIcon icon={AudioLines} size={15} />}
            />
            <DropdownMenu.SubContent className={`${playerPopoverPanel} z-tooltip w-64`}>
              <DropdownMenu.RadioGroup
                value={String(audioTrack)}
                onValueChange={(value) => onChooseAudio(Number(value))}
              >
                {audioTracks.map((track) => (
                  <Choice key={track.index} value={String(track.index)}>
                    <span className="block truncate">{track.label}</span>
                    {track.lang ? (
                      <span className="block text-caption text-media-ink-faint">
                        {track.lang.toUpperCase()}
                      </span>
                    ) : null}
                  </Choice>
                ))}
              </DropdownMenu.RadioGroup>
            </DropdownMenu.SubContent>
          </DropdownMenu.Sub>
        ) : null}

        <DropdownMenu.Sub defaultOpen={initialSubmenu === 'display'}>
          <SubTrigger
            label={strings.title.displayMode}
            value={playerDisplayModeLabel(displayMode)}
            icon={<PlayerIcon icon={Scaling} size={15} />}
          />
          <DropdownMenu.SubContent className={`${playerPopoverPanel} z-tooltip w-64`}>
            <DropdownMenu.RadioGroup
              value={displayMode}
              onValueChange={(value) => onChooseDisplayMode(value as PlayerDisplayMode)}
            >
              {PLAYER_DISPLAY_MODES.map((mode) => (
                <Choice key={mode} value={mode}>
                  {playerDisplayModeLabel(mode)}
                  <span className="block text-caption text-media-ink-faint">
                    {DISPLAY_HINTS[mode]}
                  </span>
                </Choice>
              ))}
            </DropdownMenu.RadioGroup>
          </DropdownMenu.SubContent>
        </DropdownMenu.Sub>

        <DropdownMenu.Sub defaultOpen={initialSubmenu === 'sleep'}>
          <SubTrigger
            label={strings.title.sleepTimer}
            value={sleepValue}
            icon={<PlayerIcon icon={Timer} size={15} />}
          />
          <DropdownMenu.SubContent className={`${playerPopoverPanel} z-tooltip w-64`}>
            <DropdownMenu.Item className={playerMenuRow} onSelect={() => onSleepChange(null, false)}>
              {strings.title.sleepOff}
            </DropdownMenu.Item>
            {sleepOptions().map((option) => (
              <DropdownMenu.Item
                key={option.minutes}
                className={playerMenuRow}
                onSelect={() => onSleepChange(Date.now() + option.minutes * 60_000, false)}
              >
                {option.label}
              </DropdownMenu.Item>
            ))}
            <DropdownMenu.Item className={playerMenuRow} onSelect={() => onSleepChange(null, true)}>
              {strings.title.sleepEndOfEpisode}
            </DropdownMenu.Item>
          </DropdownMenu.SubContent>
        </DropdownMenu.Sub>

        <DropdownMenu.Separator className="my-1 h-px bg-media-border" />

        {canPip ? (
          <DropdownMenu.Item className={playerMenuRow} onSelect={onTogglePip}>
            <PlayerIcon icon={PictureInPicture2} size={15} className="text-media-ink-faint" />
            <span className="min-w-0 flex-1">
              {pipActive ? strings.title.exitPictureInPicture : strings.title.pictureInPicture}
            </span>
          </DropdownMenu.Item>
        ) : null}

        <DropdownMenu.Item className={playerMenuRow} onSelect={onToggleStats}>
          <PlayerIcon icon={Activity} size={15} className="text-media-ink-faint" />
          <span className="min-w-0 flex-1">{strings.title.stats}</span>
          {statsOpen ? <PlayerIcon icon={Check} size={13} press="none" pop /> : null}
        </DropdownMenu.Item>

        <DropdownMenu.Item
          className={playerMenuRow}
          disabled={!canScreenshot}
          title={canScreenshot ? undefined : strings.title.screenshotUnavailable}
          onSelect={onScreenshot}
        >
          <span className="min-w-0 flex-1">{strings.title.screenshot}</span>
        </DropdownMenu.Item>

        <DropdownMenu.Item className={playerMenuRow} onSelect={onOpenHelp}>
          <span className="min-w-0 flex-1">{strings.title.shortcuts}</span>
        </DropdownMenu.Item>
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  );
}
