import { Captions, Check, LoaderCircle, SkipForward } from 'lucide-react';
import { PlayerIcon } from '@/features/title/player-motion';
import {
  SUBTITLE_BACKGROUND_IDS,
  SUBTITLE_DEFAULT_BACKGROUND,
  SUBTITLE_DEFAULT_COLOR,
  SUBTITLE_DEFAULT_POSITION,
  SUBTITLE_DEFAULT_SIZE,
  SUBTITLE_FONT_FAMILIES,
  SUBTITLE_MAX_OFFSET_MS,
  SUBTITLE_OFFSET_LARGE_STEP_MS,
  SUBTITLE_OFFSET_STEP_MS,
  SUBTITLE_POSITIONS,
  SUBTITLE_SIZES,
  subtitleBackgroundStyle,
  subtitleFontStack,
  subtitleSizePreviewPx,
  type SubtitleBackground,
  type SubtitlePosition,
  type SubtitleSize,
} from '@/lib/subtitles';
import { useSettings } from '@/lib/settings/use-settings';
import { strings } from '@/lib/strings';
import { subtitleLanguageLabel } from './embedded';
import { formatSubtitleDownloads } from './format';
import { formatSubtitleOffset } from './offset-format';
import { subtitleSyncNoticeText } from './sync-notice';
import type { SubtitleController, SubtitleTrack } from './types';

const MENU_ROW =
  'flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-small transition-colors duration-[var(--dur-fast)]';

function SubtitleRow({
  selected,
  onClick,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`${MENU_ROW} ${
        selected
          ? 'bg-media-ink/10 text-media-ink'
          : 'text-media-ink-muted hover:bg-media-ink/10 hover:text-media-ink'
      }`}
    >
      <span className="min-w-0 flex-1">{children}</span>
      {selected ? (
        <PlayerIcon icon={Check} size={13} press="none" pop className="shrink-0 text-media-ink" />
      ) : null}
    </button>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }): React.JSX.Element {
  return (
    <p className="px-3 pb-1 pt-2 text-micro font-semibold uppercase tracking-[0.12em] text-media-ink-faint">
      {children}
    </p>
  );
}

function TrackBadge({
  children,
  strong = false,
}: {
  children: React.ReactNode;
  strong?: boolean;
}): React.JSX.Element {
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full px-1.5 py-0.5 text-micro font-semibold uppercase tracking-[0.08em] ${
        strong
          ? 'bg-media-ink/10 text-media-ink'
          : 'border border-media-border text-media-ink-faint'
      }`}
    >
      {children}
    </span>
  );
}

function TrackRow({
  track,
  selected,
  loading,
  synced,
  onSelect,
}: {
  track: SubtitleTrack;
  selected: boolean;
  loading: boolean;
  synced: boolean;
  onSelect: () => void;
}): React.JSX.Element {
  const language = subtitleLanguageLabel(track.language);
  const online = track.source === 'opensubtitles' || track.source === 'wyzie';
  const provider =
    track.source === 'opensubtitles'
      ? strings.subtitles.sourceOpenSubtitles
      : strings.subtitles.sourceWyzie;
  const secondary = online
    ? [provider, `${formatSubtitleDownloads(track.downloadCount)} ${strings.subtitles.downloads}`]
        .filter(Boolean)
        .join(' · ')
    : `${strings.subtitles.sourceEmbedded}${track.forced ? ` · ${strings.subtitles.forced}` : ''}`;
  const releaseLine = online
    ? (track.release ?? track.label)
    : track.label !== language
      ? track.label
      : null;

  return (
    <SubtitleRow selected={selected} onClick={onSelect}>
      <span className="flex items-center gap-2">
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="truncate">{language}</span>
            {synced ? <TrackBadge strong>{strings.subtitles.synced}</TrackBadge> : null}
            {online && track.hearingImpaired ? (
              <TrackBadge>{strings.subtitles.hearingImpaired}</TrackBadge>
            ) : null}
            {online && track.format ? <TrackBadge>{track.format.toUpperCase()}</TrackBadge> : null}
          </span>
          {releaseLine ? (
            <span className="block truncate text-caption text-media-ink-muted" title={releaseLine}>
              {releaseLine}
            </span>
          ) : null}
          <span className="block truncate text-caption text-media-ink-faint">{secondary}</span>
        </span>
        {loading ? (
          <PlayerIcon
            icon={LoaderCircle}
            size={13}
            press="none"
            className="shrink-0 animate-spin text-media-ink-muted"
          />
        ) : null}
      </span>
    </SubtitleRow>
  );
}

function RetryNote({
  message,
  danger = false,
  onRetry,
}: {
  message: string;
  danger?: boolean | undefined;
  onRetry: () => void;
}): React.JSX.Element {
  return (
    <div className="px-3 py-2">
      <p
        role={danger ? 'alert' : undefined}
        className={`text-caption leading-5 ${
          danger ? 'text-[var(--danger)]' : 'text-media-ink-faint'
        }`}
      >
        {message}
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-1.5 text-caption font-semibold text-media-ink hover:underline"
      >
        {strings.subtitles.searchAgain}
      </button>
    </div>
  );
}

function OnlineSection({ controller }: { controller: SubtitleController }): React.JSX.Element {
  const { status, searchError, onlineTracks, loadingTrackId, activeTrack, syncedTrackIds } =
    controller;

  const rows = onlineTracks.map((track) => (
    <TrackRow
      key={track.id}
      track={track}
      selected={activeTrack?.id === track.id}
      loading={loadingTrackId === track.id}
      synced={syncedTrackIds.includes(track.id)}
      onSelect={() => void controller.select(track.id)}
    />
  ));

  let note: React.JSX.Element | null = null;
  if (status === 'unavailable') {
    note =
      onlineTracks.length === 0 ? (
        <p className="px-3 py-2 text-caption leading-5 text-media-ink-faint">
          {strings.subtitles.desktopOnly}
        </p>
      ) : null;
  } else if (status === 'no-key' || status === 'no-account') {
    note = (
      <RetryNote
        message={
          status === 'no-key' ? strings.subtitles.keyMissing : strings.subtitles.accountMissing
        }
        onRetry={controller.retry}
      />
    );
  } else if ((status === 'loading' || status === 'idle') && onlineTracks.length === 0) {
    note = (
      <p className="flex items-center gap-2 px-3 py-2 text-caption text-media-ink-faint">
        <PlayerIcon icon={LoaderCircle} size={12} press="none" className="animate-spin" />
        {strings.subtitles.searching}
      </p>
    );
  } else if (status === 'error') {
    note = (
      <RetryNote
        danger
        message={searchError ?? strings.subtitles.searchFailed}
        onRetry={controller.retry}
      />
    );
  } else if (status === 'ready' && onlineTracks.length === 0) {
    note = <RetryNote message={strings.subtitles.noResults} onRetry={controller.retry} />;
  }

  return (
    <>
      {rows}
      {note}
    </>
  );
}

/** The scrollable track list. The caller owns the scroll container. */
export function SubtitleTrackList({
  controller,
}: {
  controller: SubtitleController;
}): React.JSX.Element {
  const { embeddedTracks, activeTrack } = controller;

  return (
    <>
      <SubtitleRow selected={!activeTrack} onClick={() => void controller.select(null)}>
        {strings.subtitles.off}
      </SubtitleRow>

      {embeddedTracks.length > 0 ? (
        <>
          <SectionLabel>{strings.subtitles.inVideo}</SectionLabel>
          {embeddedTracks.map((track) => (
            <TrackRow
              key={track.id}
              track={track}
              selected={activeTrack?.id === track.id}
              loading={false}
              synced={controller.syncedTrackIds.includes(track.id)}
              onSelect={() => void controller.select(track.id)}
            />
          ))}
        </>
      ) : null}

      <SectionLabel>{strings.subtitles.online}</SectionLabel>
      <OnlineSection controller={controller} />

      {controller.selectError ? (
        <p
          role="alert"
          className="mx-3 mt-2 rounded-lg border border-[var(--danger)]/25 bg-[var(--danger)]/10 px-2.5 py-2 text-caption leading-5 text-[var(--danger)]"
        >
          {controller.selectError}
        </p>
      ) : null}
    </>
  );
}

/**
 * Offset and sync controls. They live outside the track list so they stay
 * reachable no matter how many online tracks the search returned.
 */
export function SubtitleOffsetBar({
  controller,
  onSync,
  variant = 'desktop',
  showTryNext = false,
  compact = false,
}: {
  controller: SubtitleController;
  onSync: () => void;
  variant?: 'desktop' | 'mobile' | undefined;
  showTryNext?: boolean | undefined;
  /** Keeps the sync action but drops its own row on short phone sheets. */
  compact?: boolean | undefined;
}): React.JSX.Element {
  const { activeTrack, offsetMs, syncNotice, rejectActiveTrack } = controller;
  const canSync = activeTrack?.source === 'opensubtitles' || activeTrack?.source === 'wyzie';
  const notice = syncNotice ? subtitleSyncNoticeText(syncNotice) : null;
  const mobile = variant === 'mobile';
  const dense = compact && mobile && !showTryNext;
  const nudgeClass = `${
    mobile ? 'h-10' : 'h-8'
  } whitespace-nowrap rounded-full border border-media-border bg-media-ink/5 text-caption font-medium text-media-ink-muted transition-colors hover:bg-media-ink/10 hover:text-media-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-media-ink disabled:opacity-40`;
  const actionClass = `${
    mobile ? 'h-10 px-2.5' : 'h-8 px-2'
  } inline-flex items-center gap-1.5 rounded-full text-caption font-medium text-media-ink-muted transition-colors hover:bg-media-ink/10 hover:text-media-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-media-ink disabled:opacity-40`;
  const denseActionClass =
    'relative inline-flex shrink-0 items-center gap-1 rounded-full py-1 text-caption font-medium text-media-ink-muted transition-colors after:absolute after:-inset-2 hover:bg-media-ink/10 hover:text-media-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-media-ink disabled:opacity-40';
  const nudgeLabel = (ms: number): string =>
    `${ms < 0 ? '−' : '+'}${(Math.abs(ms) / 1000).toFixed(1)} ${strings.subtitles.secondsUnit}`;

  return (
    <div className={mobile ? 'px-3 py-2' : 'px-3 pb-2 pt-2'}>
      <div className="flex items-center justify-between gap-3">
        <span className="text-caption text-media-ink-muted">{strings.subtitles.offset}</span>
        <span className="flex min-w-0 items-center gap-2">
          <output className="text-caption tabular-nums text-media-ink">
            {formatSubtitleOffset(offsetMs)}
          </output>
          {dense ? (
            <button type="button" onClick={onSync} disabled={!canSync} className={denseActionClass}>
              <PlayerIcon icon={Captions} size={12} />
              {strings.subtitles.syncNow}
            </button>
          ) : null}
        </span>
      </div>
      <input
        type="range"
        aria-label={strings.subtitles.offset}
        aria-valuetext={formatSubtitleOffset(offsetMs)}
        min={-SUBTITLE_MAX_OFFSET_MS / 1000}
        max={SUBTITLE_MAX_OFFSET_MS / 1000}
        step={SUBTITLE_OFFSET_STEP_MS / 1000}
        value={offsetMs / 1000}
        onChange={(event) => controller.setOffsetMs(Number(event.target.value) * 1000)}
        className={`${mobile ? 'mt-2 h-1.5' : 'mt-1.5 h-1'} range-media w-full`}
      />
      <div className="mt-2 grid grid-cols-5 gap-1.5">
        <button
          type="button"
          onClick={() => controller.nudgeOffsetMs(-SUBTITLE_OFFSET_LARGE_STEP_MS)}
          className={nudgeClass}
        >
          {nudgeLabel(-SUBTITLE_OFFSET_LARGE_STEP_MS)}
        </button>
        <button
          type="button"
          onClick={() => controller.nudgeOffsetMs(-SUBTITLE_OFFSET_STEP_MS)}
          className={nudgeClass}
        >
          {nudgeLabel(-SUBTITLE_OFFSET_STEP_MS)}
        </button>
        <button type="button" onClick={() => controller.setOffsetMs(0)} className={nudgeClass}>
          {strings.subtitles.reset}
        </button>
        <button
          type="button"
          onClick={() => controller.nudgeOffsetMs(SUBTITLE_OFFSET_STEP_MS)}
          className={nudgeClass}
        >
          {nudgeLabel(SUBTITLE_OFFSET_STEP_MS)}
        </button>
        <button
          type="button"
          onClick={() => controller.nudgeOffsetMs(SUBTITLE_OFFSET_LARGE_STEP_MS)}
          className={nudgeClass}
        >
          {nudgeLabel(SUBTITLE_OFFSET_LARGE_STEP_MS)}
        </button>
      </div>
      {dense ? null : (
        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-1 gap-y-1">
          <button type="button" onClick={onSync} disabled={!canSync} className={actionClass}>
            <PlayerIcon icon={Captions} size={12} />
            {strings.subtitles.syncNow}
          </button>
          {showTryNext ? (
            <button
              type="button"
              onClick={rejectActiveTrack}
              disabled={!activeTrack}
              className={`${actionClass} ms-auto justify-end text-end`}
            >
              <PlayerIcon icon={SkipForward} size={12} press="forward" />
              {strings.subtitles.tryNext}
            </button>
          ) : null}
        </div>
      )}
      {notice ? (
        <div className="mt-1 rounded-lg bg-media-ink/5 px-2.5 py-1.5 text-caption leading-5">
          <p className="font-semibold text-media-ink">{notice.title}</p>
          {notice.detail ? (
            <p dir="auto" className="mt-0.5 truncate text-media-ink-faint">
              {notice.detail}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function PresetGroup<T extends string>({
  label,
  value,
  options,
  onChange,
  columns,
  mobile,
}: {
  label: string;
  value: T;
  options: readonly { id: T; label: string }[];
  onChange: (value: T) => void;
  columns: number;
  mobile: boolean;
}): React.JSX.Element {
  return (
    <div className="px-3 py-2">
      <p className="text-caption text-media-ink-muted">{label}</p>
      <div
        role="group"
        aria-label={label}
        className="mt-1.5 grid gap-1 rounded-full border border-media-border bg-media-ink/5 p-1"
        style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
      >
        {options.map((option) => {
          const selected = option.id === value;
          return (
            <button
              key={option.id}
              type="button"
              aria-pressed={selected}
              title={option.label}
              onClick={() => onChange(option.id)}
              className={`${
                mobile ? 'h-9' : 'h-7'
              } min-w-0 truncate rounded-full px-1 text-caption font-medium transition-colors ${
                selected
                  ? 'bg-media-ink text-media-surface'
                  : 'text-media-ink-muted hover:bg-media-ink/10 hover:text-media-ink'
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function SubtitleStyleControls({
  variant = 'desktop',
}: {
  variant?: 'desktop' | 'mobile' | undefined;
}): React.JSX.Element {
  const { settings, update } = useSettings();
  const mobile = variant === 'mobile';
  const sizeOptions: readonly { id: SubtitleSize; label: string }[] = SUBTITLE_SIZES.map(
    (option) => ({ id: option.id, label: strings.subtitles.sizes[option.id] }),
  );
  const positionOptions: readonly { id: SubtitlePosition; label: string }[] =
    SUBTITLE_POSITIONS.map((option) => ({
      id: option.id,
      label: strings.subtitles.positions[option.id],
    }));
  const backgroundOptions: readonly { id: SubtitleBackground; label: string }[] =
    SUBTITLE_BACKGROUND_IDS.map((id) => ({ id, label: strings.subtitles.backgrounds[id] }));

  const reset = (): void => {
    update({
      subtitleSize: SUBTITLE_DEFAULT_SIZE,
      subtitleFontFamily: 'system',
      subtitleColor: SUBTITLE_DEFAULT_COLOR,
      subtitlePosition: SUBTITLE_DEFAULT_POSITION,
      subtitleBackground: SUBTITLE_DEFAULT_BACKGROUND,
    });
  };

  return (
    <>
      <PresetGroup
        label={strings.subtitles.fontSize}
        value={settings.subtitleSize}
        options={sizeOptions}
        onChange={(value) => update({ subtitleSize: value })}
        columns={4}
        mobile={mobile}
      />

      <div className="px-3 py-2">
        <label className="block text-caption text-media-ink-muted">
          {strings.subtitles.fontFamily}
          <select
            value={settings.subtitleFontFamily}
            onChange={(event) =>
              update({
                subtitleFontFamily: event.target
                  .value as (typeof SUBTITLE_FONT_FAMILIES)[number]['id'],
              })
            }
            className="mt-1.5 h-9 w-full rounded-full border border-media-border bg-media-raised px-3 text-caption text-media-ink"
          >
            {SUBTITLE_FONT_FAMILIES.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="flex items-center justify-between gap-3 px-3 py-2">
        <label className="text-caption text-media-ink-muted" htmlFor="vela-player-subtitle-color">
          {strings.subtitles.color}
        </label>
        <span className="flex items-center gap-2">
          <span className="font-mono text-caption uppercase text-media-ink-faint">
            {settings.subtitleColor}
          </span>
          <input
            id="vela-player-subtitle-color"
            type="color"
            aria-label={strings.subtitles.color}
            value={settings.subtitleColor.toLowerCase()}
            onChange={(event) => update({ subtitleColor: event.target.value.toLowerCase() })}
            className="size-7 cursor-pointer rounded-md border border-media-border bg-transparent p-0"
          />
        </span>
      </div>

      <PresetGroup
        label={strings.subtitles.position}
        value={settings.subtitlePosition}
        options={positionOptions}
        onChange={(value) => update({ subtitlePosition: value })}
        columns={3}
        mobile={mobile}
      />

      <PresetGroup
        label={strings.subtitles.background}
        value={settings.subtitleBackground}
        options={backgroundOptions}
        onChange={(value) => update({ subtitleBackground: value })}
        columns={3}
        mobile={mobile}
      />

      <div className="px-3 pb-1 pt-2">
        <p className="text-micro font-semibold uppercase tracking-[0.12em] text-media-ink-faint">
          {strings.subtitles.preview}
        </p>
        <p
          dir="auto"
          className="mt-1.5 rounded-lg bg-media-art px-2.5 py-2 text-center"
          style={{
            color: settings.subtitleColor,
            fontFamily: subtitleFontStack(settings.subtitleFontFamily),
            fontSize: `${subtitleSizePreviewPx(settings.subtitleSize)}px`,
            lineHeight: 1.3,
            ...subtitleBackgroundStyle(settings.subtitleBackground),
          }}
        >
          {strings.subtitles.previewText}
        </p>
      </div>
      <button
        type="button"
        onClick={reset}
        className={`${MENU_ROW} text-media-ink-muted hover:bg-media-ink/10 hover:text-media-ink`}
      >
        {strings.subtitles.reset}
      </button>
    </>
  );
}
