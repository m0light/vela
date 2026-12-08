import * as Popover from '@radix-ui/react-popover';
import { Captions, X } from 'lucide-react';
import {
  SubtitleOffsetBar,
  SubtitleStyleControls,
  SubtitleTrackList,
  subtitleLanguageLabel,
  type SubtitleController,
} from '@/features/subtitles';
import { strings } from '@/lib/strings';
import { cn } from '@/lib/utils/cn';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui';
import { playerPopoverPanel, playerTextButton } from './player-chrome';
import { PlayerIcon } from './player-motion';

export interface PlayerSubtitlesPanelProps {
  controller: SubtitleController;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSync: () => void;
}

/** The desktop subtitle picker: tabs, one scrolling list, one pinned footer. */
export function PlayerSubtitlesPanel({
  controller,
  open,
  onOpenChange,
  onSync,
}: PlayerSubtitlesPanelProps): React.JSX.Element {
  const activeLabel = controller.activeTrack
    ? subtitleLanguageLabel(controller.activeTrack.language)
    : strings.subtitles.off;
  const activeCode = controller.activeTrack?.language
    ? controller.activeTrack.language.slice(0, 2).toUpperCase()
    : null;

  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Popover.Trigger asChild>
        <button
          type="button"
          aria-label={strings.subtitles.title}
          aria-expanded={open}
          className={playerTextButton}
        >
          <PlayerIcon icon={Captions} size={17} />
          <span className="hidden lg:inline">{strings.subtitles.title}</span>
          {activeCode ? (
            <span className="text-caption text-media-ink-faint">{activeCode}</span>
          ) : null}
        </button>
      </Popover.Trigger>

      <Popover.Content
        side="top"
        align="end"
        sideOffset={10}
        aria-label={strings.subtitles.title}
        className={cn(
          playerPopoverPanel,
          'z-tooltip flex max-h-[min(70vh,560px)] w-[420px] max-w-[calc(100vw-24px)] flex-col p-0',
        )}
      >
        <header className="flex shrink-0 items-center gap-2 border-b border-media-border px-3 py-2.5">
          <div className="min-w-0 flex-1">
            <p className="text-small font-semibold text-media-ink">{strings.subtitles.title}</p>
            <p className="truncate text-caption text-media-ink-faint">{activeLabel}</p>
          </div>
          <button
            type="button"
            aria-label={strings.actions.close}
            onClick={() => onOpenChange(false)}
            className="grid size-9 shrink-0 place-items-center rounded-full text-media-ink-muted transition-colors hover:bg-media-ink/10 hover:text-media-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-media-ink"
          >
            <PlayerIcon icon={X} size={16} />
          </button>
        </header>

        <Tabs defaultValue="tracks" variant="segmented" className="flex min-h-0 flex-1 flex-col">
          <TabsList
            aria-label={strings.subtitles.title}
            className="mx-2 mt-2 grid shrink-0 grid-cols-2 gap-1 border-media-border bg-media-ink/5 p-1"
          >
            <TabsTrigger
              value="tracks"
              className="grid min-w-0 flex-1 place-items-center rounded-full px-0 py-1.5 text-center text-caption text-media-ink-muted hover:text-media-ink data-[state=active]:bg-media-ink data-[state=active]:text-media-surface"
            >
              {strings.subtitles.tracks}
            </TabsTrigger>
            <TabsTrigger
              value="style"
              className="grid min-w-0 flex-1 place-items-center rounded-full px-0 py-1.5 text-center text-caption text-media-ink-muted hover:text-media-ink data-[state=active]:bg-media-ink data-[state=active]:text-media-surface"
            >
              {strings.subtitles.style}
            </TabsTrigger>
          </TabsList>

          <TabsContent
            value="tracks"
            className="mt-0 flex min-h-0 flex-1 flex-col overflow-hidden"
          >
            <div data-subtitle-scroll className="min-h-0 flex-1 overflow-y-auto px-1 py-2">
              <SubtitleTrackList controller={controller} />
            </div>
          </TabsContent>

          <TabsContent value="style" className="mt-0 min-h-0 flex-1 overflow-y-auto px-1 py-2">
            <SubtitleStyleControls />
          </TabsContent>
        </Tabs>

        <div className="shrink-0 border-t border-media-border">
          <SubtitleOffsetBar
            controller={controller}
            onSync={onSync}
            showTryNext
          />
        </div>
      </Popover.Content>
    </Popover.Root>
  );
}
