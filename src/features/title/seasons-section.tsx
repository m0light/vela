import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Circle,
  CircleCheck,
  EyeOff,
  Search,
  Star,
} from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { Artwork } from '@/components/media/artwork';
import {
  EmptyState,
  ErrorState,
  ProgressBar,
  Skeleton,
  Tabs,
  TabsList,
  TabsTrigger,
  toastError,
  toastSuccess,
} from '@/components/ui';
import {
  useEpisodeWatchState,
  useLibraryToggle,
  useProgressList,
} from '@/features/library/use-library';
import { errorMessage } from '@/lib/errors';
import { usePlatform } from '@/lib/platform/provider';
import { useProfile } from '@/lib/profile/provider';
import { useSettings } from '@/lib/settings/use-settings';
import { strings } from '@/lib/strings';
import type { MediaDetail, Episode } from '@/lib/types';
import type { ProgressRow } from '@/lib/db/types';
import { isComplete, resumeAt } from '@/lib/playback/progress';
import { normalizeEmbedHost, vidlinkEmbedUrl } from '@/lib/utils/vidlink';
import { cn } from '@/lib/utils/cn';
import { countLabel, formatAirDate, formatRuntime } from './format';
import { buildNativeSeries, episodeRequest } from './series';
import { absoluteEpisodeNumber, defaultSeason, seasonTotals, visibleSeasons } from './seasons';
import { PlayerButton, type NativePlaybackRequest, type NativeSeries } from './player-dialog';
import { useSeasonEpisodes } from './use-title';

/** One page of episodes. A season can hold hundreds (long-running anime). */
const PAGE_SIZE = 12;

function EpisodeRow({
  episode,
  show,
  progress,
  absoluteNumber,
  series,
  autoOpen,
  onToggleWatched,
  watchPending,
}: {
  episode: Episode;
  show: MediaDetail;
  progress: ProgressRow | undefined;
  /** Whole-show episode number, or null when it cannot be computed reliably. */
  absoluteNumber: number | null;
  series: NativeSeries;
  /** Opens for a Resume deep link once, then stays closed. */
  autoOpen: boolean;
  onToggleWatched: (episode: Episode, watched: boolean) => void;
  watchPending: boolean;
}): React.JSX.Element {
  const platform = usePlatform();
  const { activeProfile } = useProfile();
  const { settings } = useSettings();
  const library = useLibraryToggle(show);
  const server = normalizeEmbedHost(settings.preferredServer);
  const runtime = formatRuntime(episode.runtime);
  const airDate = formatAirDate(episode.airDate, settings.language);
  const overall =
    absoluteNumber !== null && absoluteNumber !== episode.episodeNumber
      ? `#${absoluteNumber} ${strings.title.episodeOverall}`
      : null;
  const meta = [airDate, runtime, overall].filter((value): value is string => Boolean(value));
  const watched = progress ? isComplete(progress.positionSeconds, progress.durationSeconds) : false;
  const percent =
    progress && progress.durationSeconds > 0
      ? Math.min(100, Math.max(0, (progress.positionSeconds / progress.durationSeconds) * 100))
      : 0;

  const startAtSeconds = progress ? resumeAt(progress, progress.durationSeconds) : 0;
  const isResuming = startAtSeconds > 0;

  const src = vidlinkEmbedUrl({
    tmdbId: show.id,
    mediaType: 'tv',
    season: episode.seasonNumber,
    episode: episode.episodeNumber,
    autoplay: true,
    startAtSeconds,
    query: show.title,
    host: server,
  });

  const nativeRequest = useMemo<NativePlaybackRequest>(
    () => episodeRequest(show, episode, progress),
    [show, episode, progress],
  );

  const saveHistoryFor = (request: NativePlaybackRequest): void => {
    if (activeProfile === null) return;
    void platform.db.history.add({
      profileId: activeProfile.id,
      mediaType: request.mediaType,
      tmdbId: request.tmdbId,
      season: request.season ?? 0,
      episode: request.episode ?? 0,
      sourceId: server,
    });
    void library.startWatching().catch(() => undefined);
  };

  const saveHistory = (): void => saveHistoryFor(nativeRequest);

  return (
    <li className="group -mx-2 grid grid-cols-[76px_minmax(0,1fr)_auto] items-center gap-3 rounded-lg px-2 py-3 transition-colors hover:bg-bg-raised/60 sm:grid-cols-[32px_112px_minmax(0,1fr)_auto] sm:gap-4">
      <span className="hidden self-start pt-3 font-mono text-small tabular-nums text-faint sm:block">
        {String(episode.episodeNumber).padStart(2, '0')}
      </span>

      <div className="relative aspect-video w-full shrink-0 self-start overflow-hidden rounded-md bg-bg-raised">
        <Artwork
          path={episode.stillPath}
          alt=""
          size="w300"
          fallback={
            <span
              aria-hidden="true"
              className="grid h-full place-items-center text-h3 font-semibold text-[var(--text-muted)]"
            >
              {episode.episodeNumber}
            </span>
          }
        />
        {watched ? (
          <span className="absolute end-1.5 top-1.5 grid size-5 place-items-center rounded-full bg-media-scrim text-media-ink backdrop-blur">
            <Check size={11} aria-hidden="true" strokeWidth={3} />
            <span className="sr-only">{strings.title.watched}</span>
          </span>
        ) : null}
        {percent > 0 && !watched ? (
          <ProgressBar
            value={percent}
            label={strings.title.episodeProgress}
            className="absolute inset-x-2 bottom-2"
          />
        ) : null}
      </div>

      <div className="min-w-0">
        <div className="flex items-baseline gap-2">
          <h3
            className={cn('truncate text-body font-medium', watched ? 'text-muted' : 'text-text')}
          >
            {episode.name}
          </h3>
          {episode.voteAverage > 0 ? (
            <span className="hidden shrink-0 items-center gap-1 text-caption tabular-nums text-faint sm:inline-flex">
              <Star
                size={10}
                aria-hidden="true"
                fill="currentColor"
                className="text-[var(--star)]"
              />
              {episode.voteAverage.toFixed(1)}
            </span>
          ) : null}
        </div>
        <p className="mt-0.5 truncate text-caption text-faint">
          {meta.length > 0 ? meta.join(' · ') : strings.title.episodeTba}
        </p>
        {episode.overview ? (
          <p className="mt-1 line-clamp-1 text-small text-muted">{episode.overview}</p>
        ) : null}
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={() => onToggleWatched(episode, !watched)}
          disabled={watchPending}
          aria-pressed={watched}
          aria-label={watched ? strings.actions.markUnwatched : strings.actions.markWatched}
          title={
            watched
              ? `${strings.actions.markUnwatched}: ${episode.name}`
              : `${strings.actions.markWatched}: ${episode.name}`
          }
          className={cn(
            'grid size-8 place-items-center rounded-full border transition-colors active:scale-[0.97] disabled:opacity-50',
            watched
              ? 'border-transparent bg-accent-soft text-text'
              : 'border-border text-faint hover:border-border-strong hover:text-text',
          )}
        >
          {watched ? (
            <CircleCheck
              size={15}
              aria-hidden="true"
              fill="currentColor"
              className="text-[var(--accent)]"
            />
          ) : (
            <Circle size={15} aria-hidden="true" />
          )}
        </button>
        {src ? (
          <PlayerButton
            src={src}
            title={`${episode.episodeNumber}. ${episode.name}`}
            server={server}
            ambient={episode.stillPath}
            native={nativeRequest}
            series={series}
            onStart={saveHistory}
            onEpisodeStart={saveHistoryFor}
            autoOpen={autoOpen}
            variant="ghost"
            iconOnly
            className="size-8 rounded-full border border-border bg-surface px-0 text-text hover:border-border-strong hover:bg-bg-hover"
            label={isResuming ? strings.actions.resume : strings.actions.play}
          />
        ) : null}
      </div>
    </li>
  );
}

function SeasonTabs({
  seasons,
  current,
  watchedBySeason,
  onSelect,
}: {
  seasons: ReturnType<typeof visibleSeasons>;
  current: ReturnType<typeof visibleSeasons>[number];
  watchedBySeason: Map<number, number>;
  onSelect: (value: string) => void;
}): React.JSX.Element {
  return (
    <Tabs value={String(current.seasonNumber)} onValueChange={onSelect} className="mt-5">
      <TabsList
        className="no-scrollbar w-fit max-w-full overflow-x-auto overflow-y-hidden border-b border-border"
        aria-label={strings.title.seasons}
      >
        {seasons.map((season) => {
          const watched = watchedBySeason.get(season.seasonNumber) ?? 0;
          return (
            <TabsTrigger
              key={season.id}
              value={String(season.seasonNumber)}
              className="group shrink-0 gap-2 px-2.5 pb-3 pt-1"
            >
              <span>{season.name}</span>
              <span className="font-mono text-micro tabular-nums text-faint group-data-[state=active]:text-muted">
                {watched}/{season.episodeCount > 0 ? season.episodeCount : '—'}
              </span>
            </TabsTrigger>
          );
        })}
      </TabsList>
    </Tabs>
  );
}

export function SeasonsSection({ detail }: { detail: MediaDetail }): React.JSX.Element | null {
  const seasons = visibleSeasons(detail.seasons);
  const [params, setParams] = useSearchParams();
  // `Number('')` is 0, so a missing param must stay null — otherwise Specials
  // (season 0) would be selected before the user picked anything.
  const requestedParam = params.get('season');
  const requested =
    requestedParam !== null && requestedParam.trim() !== '' ? Number(requestedParam) : null;
  const selectedFromUrl =
    requested !== null && Number.isInteger(requested)
      ? seasons.find((season) => season.seasonNumber === requested)
      : undefined;
  const requestedEpisodeParam = params.get('episode');
  const requestedEpisode =
    requestedEpisodeParam !== null && requestedEpisodeParam.trim() !== ''
      ? Number(requestedEpisodeParam)
      : null;
  const autoOpenEpisode =
    requestedEpisode !== null && Number.isInteger(requestedEpisode) ? requestedEpisode : null;
  const [selected, setSelected] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [hideWatched, setHideWatched] = useState(false);
  const [page, setPage] = useState(0);
  const listTop = useRef<HTMLDivElement>(null);
  const current =
    selectedFromUrl ??
    seasons.find((season) => String(season.seasonNumber) === selected) ??
    defaultSeason(seasons);
  const episodes = useSeasonEpisodes(detail.id, current?.seasonNumber ?? null, current !== null);
  const progress = useProgressList();
  const { activeProfile } = useProfile();
  const watchState = useEpisodeWatchState();

  const progressRows = progress.rows;
  const seasonValue = current ? String(current.seasonNumber) : '';
  const hasManySeasons = seasons.length > 20;
  const totals = seasonTotals(detail.seasons);
  const episodeTotal = totals?.episodes ?? detail.numberOfEpisodes ?? null;

  const watchedBySeason = useMemo(() => {
    const map = new Map<number, number>();
    for (const row of progressRows) {
      if (
        row.mediaType !== 'tv' ||
        row.tmdbId !== detail.id ||
        !isComplete(row.positionSeconds, row.durationSeconds)
      ) {
        continue;
      }
      map.set(row.season, (map.get(row.season) ?? 0) + 1);
    }
    return map;
  }, [progressRows, detail.id]);

  const watchedTotal = useMemo(
    () =>
      [...watchedBySeason.entries()]
        .filter(([season]) => season > 0)
        .reduce((sum, [, count]) => sum + count, 0),
    [watchedBySeason],
  );

  // A returning series is never finished, even when the viewer is caught up.
  // Only an ended show with every numbered episode watched earns the shelf.
  const ended = ['ended', 'canceled', 'cancelled'].includes(detail.status.trim().toLowerCase());
  const numberedEpisodes = totals?.episodes ?? null;
  const seriesFinished =
    ended && numberedEpisodes !== null && numberedEpisodes > 0 && watchedTotal >= numberedEpisodes;
  const library = useLibraryToggle(detail, { finished: seriesFinished });

  const watchedSummary =
    watchedTotal > 0
      ? episodeTotal !== null && episodeTotal > 0
        ? strings.title.watchedOf
            .replace('{watched}', String(watchedTotal))
            .replace('{total}', String(episodeTotal))
        : strings.title.watchedOnly.replace('{watched}', String(watchedTotal))
      : null;

  const toggleWatched = (episode: Episode, watched: boolean): void => {
    void watchState
      .setWatched({
        mediaType: 'tv',
        tmdbId: detail.id,
        season: episode.seasonNumber,
        episode: episode.episodeNumber,
        watched,
        durationSeconds: episode.runtime ? episode.runtime * 60 : 1,
      })
      .then(() => {
        if (watched) void library.startWatching().catch(() => undefined);
        toastSuccess(watched ? strings.library.markedWatched : strings.library.markedUnwatched);
      })
      .catch(() => toastError(strings.library.progressUpdateFailed));
  };

  const chooseSeason = (value: string): void => {
    setSelected(value);
    setPage(0);
    const next = new URLSearchParams(params);
    next.set('season', value);
    next.delete('episode');
    setParams(next, { replace: true });
  };

  const episodeProgress = useMemo(() => {
    const map = new Map<number, ProgressRow>();
    if (!current) return map;
    for (const row of progressRows) {
      if (
        row.mediaType === 'tv' &&
        row.tmdbId === detail.id &&
        row.season === current.seasonNumber
      ) {
        map.set(row.episode, row);
      }
    }
    return map;
  }, [progressRows, current, detail.id]);

  // The dialog can move between episodes without closing, so it receives the
  // whole season rather than only the row that was clicked.
  const series = useMemo<NativeSeries>(
    () =>
      buildNativeSeries({
        detail,
        episodes: episodes.data ?? [],
        season: current,
        progress: episodeProgress,
      }),
    [detail, episodes.data, episodeProgress, current],
  );

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (episodes.data ?? []).filter((episode) => {
      const row = episodeProgress.get(episode.episodeNumber);
      const watched = row ? isComplete(row.positionSeconds, row.durationSeconds) : false;
      if (hideWatched && watched) return false;
      if (!needle) return true;
      return `${episode.episodeNumber}. ${episode.name} ${episode.overview}`
        .toLowerCase()
        .includes(needle);
    });
  }, [episodes.data, query, hideWatched, episodeProgress]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  const pageEpisodes = filtered.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);
  const firstShown = filtered.length === 0 ? 0 : currentPage * PAGE_SIZE + 1;
  const lastShown = currentPage * PAGE_SIZE + pageEpisodes.length;

  // A season change always starts at the first page.
  useEffect(() => {
    setPage(0);
  }, [current?.seasonNumber]);

  // A Resume link (?season=3&episode=42) must open the page that holds it.
  useEffect(() => {
    if (autoOpenEpisode === null) return;
    const list = episodes.data ?? [];
    const index = list.findIndex(
      (episode) =>
        episode.episodeNumber === autoOpenEpisode && episode.seasonNumber === current?.seasonNumber,
    );
    if (index >= 0) setPage(Math.floor(index / PAGE_SIZE));
  }, [autoOpenEpisode, current?.seasonNumber, episodes.data]);

  const goToPage = (next: number): void => {
    setPage(Math.min(Math.max(next, 0), pageCount - 1));
    listTop.current?.scrollIntoView?.({ block: 'start' });
  };

  if (seasons.length === 0 || !current) return null;

  const shouldAutoOpen = (episode: Episode): boolean =>
    activeProfile !== null &&
    !progress.isLoading &&
    autoOpenEpisode !== null &&
    episode.episodeNumber === autoOpenEpisode &&
    episode.seasonNumber === current.seasonNumber;

  const listHeader = (
    <div className="flex items-baseline justify-between gap-4 border-b border-border pb-2">
      <h2 className="text-h3 font-semibold text-[var(--text)]">{current.name}</h2>
      <span className="text-caption tabular-nums text-[var(--text-faint)]">
        {countLabel(
          episodes.data?.length ?? current.episodeCount,
          strings.title.episode,
          strings.title.episodePlural,
        )}
      </span>
    </div>
  );

  const listBody = episodes.isLoading ? (
    <Skeleton variant="text" count={6} />
  ) : episodes.isError ? (
    <ErrorState
      size="inline"
      description={errorMessage(episodes.error)}
      onRetry={() => void episodes.refetch()}
    />
  ) : (episodes.data ?? []).length === 0 ? (
    <EmptyState title={strings.states.emptyTitle} description={strings.title.noEpisodes} />
  ) : filtered.length === 0 ? (
    <div className="py-16 text-center">
      <p className="text-small text-muted">{strings.title.noMatchingEpisodes}</p>
      <button
        type="button"
        onClick={() => {
          setQuery('');
          setHideWatched(false);
          setPage(0);
        }}
        className="mt-3 text-small font-medium text-[var(--text)] underline underline-offset-4"
      >
        {strings.title.clearFilters}
      </button>
    </div>
  ) : (
    <>
      <ul>
        {pageEpisodes.map((episode) => (
          <EpisodeRow
            key={`${episode.seasonNumber}-${episode.episodeNumber}`}
            episode={episode}
            show={detail}
            progress={episodeProgress.get(episode.episodeNumber)}
            absoluteNumber={absoluteEpisodeNumber(
              detail.seasons,
              episode.seasonNumber,
              episode.episodeNumber,
            )}
            series={series}
            autoOpen={shouldAutoOpen(episode)}
            onToggleWatched={toggleWatched}
            watchPending={watchState.pending}
          />
        ))}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border py-3">
        <p className="text-caption tabular-nums text-[var(--text-faint)]">
          {strings.title.episodeRange
            .replace('{from}', String(firstShown))
            .replace('{to}', String(lastShown))
            .replace('{total}', String(filtered.length))}
        </p>
        {pageCount > 1 ? (
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label={strings.title.previousPage}
              disabled={currentPage === 0}
              onClick={() => goToPage(currentPage - 1)}
              className="grid size-8 place-items-center rounded-full border border-border text-muted transition-colors hover:border-border-strong hover:text-text disabled:opacity-30"
            >
              <ChevronLeft size={15} aria-hidden="true" className="rtl:rotate-180" />
            </button>
            <span className="min-w-[92px] text-center text-caption tabular-nums text-muted">
              {strings.title.pageOf
                .replace('{page}', String(currentPage + 1))
                .replace('{pages}', String(pageCount))}
            </span>
            <button
              type="button"
              aria-label={strings.title.nextPage}
              disabled={currentPage >= pageCount - 1}
              onClick={() => goToPage(currentPage + 1)}
              className="grid size-8 place-items-center rounded-full border border-border text-muted transition-colors hover:border-border-strong hover:text-text disabled:opacity-30"
            >
              <ChevronRight size={15} aria-hidden="true" className="rtl:rotate-180" />
            </button>
          </div>
        ) : null}
      </div>
    </>
  );

  return (
    <section aria-labelledby="seasons-heading">
      <h2 id="seasons-heading" className="sr-only">
        {strings.title.episodes}
      </h2>

      {hasManySeasons ? (
        <label className="mt-1 flex max-w-[320px] flex-col gap-1">
          <span className="text-caption text-[var(--text-muted)]">
            {strings.title.seasonSelect}
          </span>
          <select
            aria-label={strings.title.seasonSelect}
            value={seasonValue}
            onChange={(event) => chooseSeason(event.target.value)}
            className="h-10 rounded-none border-0 border-b border-border bg-transparent px-0 text-small text-text focus-visible:border-text focus-visible:ring-0"
          >
            {seasons.map((season) => {
              const watched = watchedBySeason.get(season.seasonNumber) ?? 0;
              return (
                <option key={season.id} value={String(season.seasonNumber)}>
                  {season.name}
                  {watched > 0
                    ? ` · ${watched}${season.episodeCount > 0 ? `/${season.episodeCount}` : ''}`
                    : ''}
                </option>
              );
            })}
          </select>
        </label>
      ) : (
        <SeasonTabs
          seasons={seasons}
          current={current}
          watchedBySeason={watchedBySeason}
          onSelect={chooseSeason}
        />
      )}

      <div ref={listTop} className="scroll-mt-6" />

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <label className="relative">
          <span className="sr-only">{strings.title.searchEpisodes}</span>
          <Search
            size={14}
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 start-2.5 my-auto text-faint"
          />
          <input
            type="search"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(0);
            }}
            placeholder={strings.title.searchEpisodes}
            className="h-9 w-[220px] rounded-md border border-border bg-transparent ps-8 pe-3 text-small text-text placeholder:text-faint focus:border-border-strong focus:outline-none"
          />
        </label>
        <button
          type="button"
          onClick={() => {
            setHideWatched((value) => !value);
            setPage(0);
          }}
          aria-pressed={hideWatched}
          className={cn(
            'inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-small transition-colors',
            hideWatched
              ? 'border-transparent bg-accent-soft text-text'
              : 'border-border text-muted hover:border-border-strong hover:text-text',
          )}
        >
          <EyeOff size={13} aria-hidden="true" />
          {strings.title.hideWatched}
        </button>
        {watchedSummary ? (
          <span className="ms-auto flex items-center gap-3">
            <span className="hidden text-caption tabular-nums text-[var(--text-faint)] sm:inline">
              {watchedSummary}
            </span>
            <ProgressBar
              value={episodeTotal ? (watchedTotal / episodeTotal) * 100 : 0}
              label={strings.title.watched}
              className="w-20"
            />
          </span>
        ) : null}
      </div>

      <div
        className="mt-5"
        {...(hasManySeasons ? {} : { role: 'tabpanel', 'aria-label': current.name })}
      >
        {listHeader}
        {listBody}
      </div>
    </section>
  );
}
