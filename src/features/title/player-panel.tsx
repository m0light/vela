import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import {
  Check,
  ChevronDown,
  Eye,
  EyeOff,
  ExternalLink,
  Play,
  Search,
  SkipForward,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Artwork } from '@/components/media/artwork';
import { AUTO_SERVER, type ServerOption } from '@/lib/playback/server-labels';
import { strings } from '@/lib/strings';
import { playerMenuRow, playerPopoverPanel } from './player-chrome';
import { countLabel, formatRuntime } from './format';
import { PlayerIcon } from './player-motion';
import type { NativeSeries, NativeSeriesEpisode } from './player-types';

interface PlayerSidePanelProps {
  title: string;
  series?: NativeSeries | null | undefined;
  currentKey?: string | null | undefined;
  server: string;
  servers: readonly ServerOption[];
  onServerChange: (value: string) => void;
  onSeasonChange?: ((season: number) => void) | undefined;
  loading?: boolean | undefined;
  onSelectEpisode?: ((episode: NativeSeriesEpisode) => void) | undefined;
  onClose: () => void;
  onOpenExternal: () => void;
  /** What is actually playing; may differ from the stored preference. */
  activeServerLabel?: string | null | undefined;
  /** The session is resolving a new source right now. */
  switching?: boolean | undefined;
}

function EpisodeCard({
  item,
  current,
  spoilers,
  onSelect,
}: {
  item: NativeSeriesEpisode;
  current: boolean;
  spoilers: boolean;
  onSelect: () => void;
}): React.JSX.Element {
  const runtime = formatRuntime(item.runtimeMinutes);
  const hidden = !current && !spoilers;

  return (
    <li>
      <button
        type="button"
        onClick={onSelect}
        aria-current={current ? 'true' : undefined}
        className={`group w-full rounded-md p-1.5 text-left transition-colors ${
          current ? 'bg-media-ink/[0.09]' : 'hover:bg-media-ink/[0.05]'
        }`}
      >
        <span className="relative block aspect-video w-full overflow-hidden rounded-md bg-media-ink/5">
          <Artwork
            path={item.stillPath}
            alt=""
            size="w300"
            srcSizes={['w300', 'w500']}
            sizes="380px"
            className={hidden ? 'scale-105 blur-md brightness-50' : ''}
            fallback={
              <span className="grid h-full place-items-center text-h3 font-semibold text-media-ink-faint">
                {item.number ?? item.label.slice(0, 1)}
              </span>
            }
          />
          <span className="absolute inset-0 grid place-items-center">
            <span className="grid size-9 place-items-center rounded-full border border-media-border-strong bg-media-scrim text-media-ink shadow-lg backdrop-blur transition-transform group-hover:scale-105">
              <PlayerIcon icon={Play} size={14} className="translate-x-px" fill="currentColor" />
            </span>
          </span>
          {current ? (
            <span className="absolute end-2 top-2 rounded-full bg-media-ink px-2.5 py-1 text-micro font-semibold uppercase tracking-[0.12em] text-media-surface">
              {strings.title.watching}
            </span>
          ) : item.watched ? (
            <span className="absolute end-2 top-2 grid size-7 place-items-center rounded-full bg-media-ink text-media-surface">
              <PlayerIcon icon={Check} size={14} press="none" pop />
              <span className="sr-only">{strings.title.watched}</span>
            </span>
          ) : null}
          {hidden ? (
            <span className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1.5 bg-media-scrim py-1.5 text-caption font-medium text-media-ink-muted backdrop-blur">
              <PlayerIcon icon={EyeOff} size={11} /> {strings.title.revealSpoiler}
            </span>
          ) : null}
        </span>

        <span className="mt-2 flex items-baseline justify-between gap-2 px-1">
          <span className="min-w-0 truncate text-small font-semibold text-media-ink">
            {item.label}
          </span>
          {runtime ? (
            <span className="shrink-0 text-caption tabular-nums text-media-ink-faint">
              {runtime}
            </span>
          ) : null}
        </span>
        {item.overview ? (
          <span
            className={`mt-1 line-clamp-2 px-1 text-caption leading-5 text-media-ink-faint ${
              hidden ? 'select-none blur-[3px]' : ''
            }`}
          >
            {item.overview}
          </span>
        ) : null}
      </button>
    </li>
  );
}

export function PlayerSidePanel({
  title,
  series,
  currentKey,
  server,
  servers,
  onServerChange,
  onSeasonChange,
  loading,
  onSelectEpisode,
  onClose,
  onOpenExternal,
  activeServerLabel,
  switching = false,
}: PlayerSidePanelProps): React.JSX.Element {
  const [query, setQuery] = useState('');
  // Episode titles and thumbnails are part of normal browsing; the toggle is
  // for people who want the upcoming list hidden until they reveal it.
  const [spoilers, setSpoilers] = useState(true);
  const selectedServer = servers.find((option) => option.id === server);
  const preferenceLabel =
    server === AUTO_SERVER
      ? strings.title.sourceAuto
      : (selectedServer?.label ?? strings.title.sourceAuto);
  const valueLabel =
    server === AUTO_SERVER && activeServerLabel
      ? `${preferenceLabel} (${activeServerLabel})`
      : preferenceLabel;
  const switchingTarget =
    server === AUTO_SERVER ? (activeServerLabel ?? preferenceLabel) : preferenceLabel;
  const sourceStatus = switching
    ? strings.title.switchingTo.replace('{server}', switchingTarget)
    : activeServerLabel
      ? strings.title.playingFrom.replace('{server}', activeServerLabel)
      : null;

  const episodes = useMemo(() => series?.episodes ?? [], [series?.episodes]);
  const filtered = useMemo(
    () =>
      query.trim()
        ? episodes.filter((item) =>
            `${item.label} ${item.overview ?? ''}`
              .toLowerCase()
              .includes(query.trim().toLowerCase()),
          )
        : episodes,
    [episodes, query],
  );
  const currentIndex = episodes.findIndex((item) => item.key === currentKey);
  const next = currentIndex >= 0 ? episodes[currentIndex + 1] : undefined;
  const seasons = series?.seasons ?? [];
  const seasonMeta = seasons.find((item) => item.number === series?.seasonNumber);
  const episodeCount = episodes.length || seasonMeta?.episodeCount || 0;
  const seasonLabel =
    series?.seasonName ??
    seasonMeta?.name ??
    (series?.seasonNumber !== undefined ? `Season ${series.seasonNumber}` : null);

  return (
    <aside
      aria-label={series ? strings.title.episodes : strings.title.playback}
      className="absolute inset-0 z-player-overlay flex w-full flex-col border-media-border bg-media/95 text-media-ink shadow-[var(--media-shadow)] backdrop-blur-2xl sm:inset-auto sm:bottom-[96px] sm:end-3 sm:top-[80px] sm:w-[var(--layout-player-panel)] sm:rounded-xl sm:border"
    >
      <header className="flex shrink-0 items-start gap-3 border-b border-media-border px-4 py-4">
        <div className="min-w-0 flex-1">
          <p className="truncate text-caption font-semibold uppercase tracking-[0.16em] text-media-ink-faint">
            {series ? (series.title ?? title) : strings.title.playback}
          </p>
          <h2 className="mt-1 truncate text-body-strong font-semibold">
            {series ? strings.title.episodes : title}
          </h2>
        </div>
        <button
          type="button"
          aria-label={strings.actions.close}
          onClick={onClose}
          className="grid size-9 shrink-0 place-items-center rounded-full border border-media-border bg-media-ink/5 text-media-ink-muted transition-colors hover:bg-media-ink/10 hover:text-media-ink"
        >
          <PlayerIcon icon={X} size={16} press="scale" />
        </button>
      </header>

      <div className="shrink-0 border-b border-media-border px-4 py-3">
        <DropdownMenu.Root modal={false}>
          <DropdownMenu.Trigger asChild disabled={switching}>
            <button
              type="button"
              aria-label={strings.title.source}
              className="flex h-9 w-full items-center gap-2 rounded-full border border-media-border bg-media-ink/5 px-3 text-left transition-colors hover:bg-media-ink/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-media-ink disabled:opacity-60"
            >
              <span className="shrink-0 text-micro font-semibold uppercase tracking-[0.12em] text-media-ink-faint">
                {strings.title.source}
              </span>
              <span className="h-3.5 w-px shrink-0 bg-media-border" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate text-caption font-semibold text-media-ink">
                {valueLabel}
              </span>
              <PlayerIcon
                icon={ChevronDown}
                size={13}
                press="none"
                className="shrink-0 text-media-ink-faint"
              />
            </button>
          </DropdownMenu.Trigger>

          <DropdownMenu.Portal>
            <DropdownMenu.Content
              side="bottom"
              align="start"
              sideOffset={6}
              className={`${playerPopoverPanel} z-tooltip w-[var(--radix-dropdown-menu-trigger-width)]`}
            >
              <DropdownMenu.RadioGroup value={server} onValueChange={onServerChange}>
                {servers.map((option) => (
                  <DropdownMenu.RadioItem
                    key={option.id}
                    value={option.id}
                    className={playerMenuRow}
                  >
                    <DropdownMenu.ItemIndicator>
                      <PlayerIcon
                        icon={Check}
                        size={13}
                        press="none"
                        pop
                        className="shrink-0 text-media-ink"
                      />
                    </DropdownMenu.ItemIndicator>
                    <span className="min-w-0 flex-1">
                      {option.id === AUTO_SERVER ? strings.title.sourceAuto : option.label}
                    </span>
                  </DropdownMenu.RadioItem>
                ))}
              </DropdownMenu.RadioGroup>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>

        {sourceStatus ? (
          <p className="mt-1.5 text-caption text-media-ink-muted" aria-live="polite">
            {sourceStatus}
          </p>
        ) : null}
        <p className="mt-1 text-caption leading-5 text-media-ink-faint">
          {strings.title.sourceHint}
        </p>
      </div>

      {series ? (
        <div className="shrink-0 space-y-2.5 border-b border-media-border px-4 py-3.5">
          <div className="flex items-center gap-2">
            {seasons.length > 1 ? (
              <label className="flex h-9 shrink-0 items-center gap-1 rounded-full border border-media-border bg-media-ink/5 ps-3 pe-2 focus-within:border-media-border-strong">
                <select
                  aria-label={strings.title.seasonSelect}
                  value={series.seasonNumber ?? ''}
                  onChange={(event) => onSeasonChange?.(Number(event.target.value))}
                  className="max-w-[128px] cursor-pointer appearance-none truncate bg-transparent text-caption font-semibold text-media-ink outline-none"
                >
                  {seasons.map((item) => (
                    <option key={item.number} value={item.number} className="bg-media-raised">
                      {item.name}
                    </option>
                  ))}
                </select>
                <PlayerIcon
                  icon={ChevronDown}
                  size={13}
                  press="none"
                  className="shrink-0 text-media-ink-faint"
                />
              </label>
            ) : (
              <span className="inline-flex h-9 shrink-0 items-center rounded-full border border-media-border bg-media-ink/5 px-3 text-caption font-semibold text-media-ink">
                {seasonLabel ?? strings.title.seasons}
              </span>
            )}

            <label className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-full border border-media-border bg-media-ink/5 px-3 focus-within:border-media-border-strong">
              <PlayerIcon
                icon={Search}
                size={13}
                press="none"
                className="shrink-0 text-media-ink-faint"
              />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={strings.title.searchEpisodes}
                aria-label={strings.title.searchEpisodes}
                className="min-w-0 flex-1 bg-transparent text-caption text-media-ink outline-none placeholder:text-media-ink-faint"
              />
            </label>

            <button
              type="button"
              disabled={!next}
              onClick={() => next && onSelectEpisode?.(next)}
              aria-label={strings.title.nextEpisode}
              className="grid size-9 shrink-0 place-items-center rounded-full border border-media-border bg-media-ink/5 text-media-ink-muted transition-colors hover:bg-media-ink/10 hover:text-media-ink disabled:opacity-30"
            >
              <PlayerIcon icon={SkipForward} size={15} press="forward" />
            </button>
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              aria-pressed={spoilers}
              onClick={() => setSpoilers((value) => !value)}
              className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-caption font-medium transition-colors ${
                spoilers
                  ? 'border-media-ink bg-media-ink text-media-surface'
                  : 'border-media-border bg-media-ink/5 text-media-ink-faint hover:text-media-ink'
              }`}
            >
              {spoilers ? (
                <PlayerIcon icon={EyeOff} size={12} />
              ) : (
                <PlayerIcon icon={Eye} size={12} />
              )}{' '}
              {spoilers ? strings.title.hideSpoilers : strings.title.showSpoilers}
            </button>
          </div>
        </div>
      ) : null}

      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4 pt-3">
        {series ? (
          <>
            <div className="px-1.5 pb-3">
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="text-body font-semibold text-media-ink">
                  {seasonLabel ?? strings.title.seasons}
                </h3>
                <span className="text-caption font-medium uppercase tracking-[0.1em] text-media-ink-faint">
                  {countLabel(episodeCount, strings.title.episode, strings.title.episodePlural)}
                </span>
              </div>
              {series.seasonOverview ? (
                <p className="mt-1.5 line-clamp-3 text-caption text-media-ink-faint">
                  {series.seasonOverview}
                </p>
              ) : null}
            </div>

            {loading ? (
              <p className="px-2 py-8 text-center text-caption text-media-ink-faint">
                {strings.states.loading}
              </p>
            ) : filtered.length === 0 ? (
              <p className="px-2 py-8 text-center text-caption text-media-ink-faint">
                {query.trim() ? strings.title.noMatchingEpisodes : strings.title.noEpisodes}
              </p>
            ) : (
              <ul className="space-y-1.5">
                {filtered.map((item) => (
                  <EpisodeCard
                    key={item.key}
                    item={item}
                    current={item.key === currentKey}
                    spoilers={spoilers}
                    onSelect={() => onSelectEpisode?.(item)}
                  />
                ))}
              </ul>
            )}
          </>
        ) : (
          <div className="space-y-3 px-1.5">
            <p className="text-caption leading-5 text-media-ink-faint">
              {strings.title.playbackHint}
            </p>
            <p className="text-caption text-media-ink-faint">
              {strings.title.playbackNoteEmbedProgress}
            </p>
            <button
              type="button"
              onClick={onOpenExternal}
              className="inline-flex items-center gap-1.5 text-caption font-medium text-media-ink-muted hover:text-media-ink"
            >
              {strings.actions.openInBrowser}{' '}
              <PlayerIcon icon={ExternalLink} size={12} press="none" />
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
