import {
  ArrowDownWideNarrow,
  ArrowUp,
  ArrowUpDown,
  ArrowUpNarrowWide,
  Shuffle,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { GenrePills } from '@/components/media/genre-pills';
import { InfiniteMediaGrid } from '@/components/media/infinite-media-grid';
import { QuickLookDialog } from '@/components/media/quick-look';
import { Button, PageHeader, Skeleton, toastSuccess } from '@/components/ui';
import { mediaKey } from '@/features/catalog/home-rails';
import { useProgressList, useRatings, progressPercent } from '@/features/library/use-library';
import { useGenres } from '@/features/title/use-title';
import { useImdbChart, useImdbRatings, useImdbStatus } from '@/lib/api/imdb/hooks';
import { applyImdbRatings } from '@/lib/api/imdb/ratings';
import { IMDB_MIN_FILTER_VOTES } from '@/lib/api/imdb/types';
import { errorMessage } from '@/lib/errors';
import { useScrolled } from '@/lib/hooks/use-scrolled';
import { isComplete } from '@/lib/playback/progress';
import { useSettings } from '@/lib/settings/use-settings';
import { strings } from '@/lib/strings';
import type { DiscoverQuery, Genre, MediaSummary, MediaType } from '@/lib/types';
import { FilterChip, FilterSelect } from './browse-controls';
import {
  browseStateSignature,
  describeBrowseState,
  emptyBrowseState,
  hasStructuralFilters,
  readBrowseState,
  structuralFilterCount,
  toDiscoverQuery,
  updateBrowseState,
  writeBrowseState,
  type BrowseState,
} from './browse-filters';
import { catalogSortLabel, chartSortLabel, formatCount } from './browse-labels';
import {
  CATALOG_SORTS,
  SORT_DEFAULT_DIRECTION,
  isChartOnlySort,
  isChartSort,
  type BrowseSort,
  type SortDirection,
} from './browse-options';
import { applyBrowsePreset, type BrowsePreset } from './browse-presets';
import { BrowseRefine } from './browse-refine';
import { BrowseSpotlight } from './browse-spotlight';
import { useWatchProviders } from './use-browse-options';
import { useBrowseCatalog } from './use-browse-catalog';
import {
  loadSavedViews,
  removeSavedView,
  saveBrowseView,
  stateFromSavedView,
  type SavedBrowseView,
} from './browse-views';

interface BrowseScreenProps {
  type: MediaType;
  title: string;
  description: string;
  /** Filters always applied, e.g. a genre page's genre id. */
  baseFilters?: DiscoverQuery;
}

function compareChartItems(left: MediaSummary, right: MediaSummary, sort: BrowseSort): number {
  switch (sort) {
    case 'ranking':
      return (
        (left.imdbRank ?? Number.MAX_SAFE_INTEGER) - (right.imdbRank ?? Number.MAX_SAFE_INTEGER)
      );
    case 'imdb':
      return (right.imdbRating ?? -1) - (left.imdbRating ?? -1);
    case 'newest':
      return (right.releaseDate ?? right.year ?? '').localeCompare(
        left.releaseDate ?? left.year ?? '',
      );
    case 'votes':
      return (right.imdbVoteCount ?? -1) - (left.imdbVoteCount ?? -1);
    case 'title':
      return left.title.localeCompare(right.title);
    case 'runtime':
      return (
        (left.runtimeMinutes ?? Number.MAX_SAFE_INTEGER) -
        (right.runtimeMinutes ?? Number.MAX_SAFE_INTEGER)
      );
    default:
      return 0;
  }
}

function sortChartItems(
  items: MediaSummary[],
  sort: BrowseSort,
  direction: SortDirection,
): MediaSummary[] {
  const sorted = [...items].sort((left, right) => compareChartItems(left, right, sort));
  return direction === SORT_DEFAULT_DIRECTION[sort] ? sorted : sorted.reverse();
}

function BackToTop(): React.JSX.Element | null {
  const scrolled = useScrolled({ threshold: 900 });
  if (!scrolled) return null;

  return (
    <button
      type="button"
      onClick={() => {
        const main = document.getElementById('main-content');
        main?.scrollTo({ top: 0, behavior: 'smooth' });
      }}
      className="fixed bottom-[calc(var(--space-16)+env(safe-area-inset-bottom,0px)+var(--space-3))] end-6 z-sticky inline-flex items-center gap-2 rounded-full border border-border bg-surface px-4 py-2.5 text-small font-semibold text-text shadow-card transition-colors hover:border-border-strong md:bottom-6"
    >
      <ArrowUp size={15} aria-hidden="true" />
      {strings.browse.backToTop}
    </button>
  );
}

interface SortControlProps {
  usingChart: boolean;
  type: MediaType;
  value: BrowseSort;
  imdbConfigured: boolean;
  direction: SortDirection;
  onChange: (value: BrowseSort) => void;
  onToggleDirection: () => void;
}

function SortControl({
  usingChart,
  type,
  value,
  imdbConfigured,
  direction,
  onChange,
  onToggleDirection,
}: SortControlProps): React.JSX.Element {
  return (
    <div className="flex items-center gap-2">
      <FilterSelect
        label={strings.browse.sort}
        icon={ArrowUpDown}
        value={value}
        onChange={(next) => onChange(next as BrowseSort)}
        className="min-w-[168px]"
      >
        {usingChart
          ? (['ranking', 'imdb', 'newest', 'votes', 'title', 'runtime'] as const).map((sort) => (
              <option key={sort} value={sort}>
                {chartSortLabel(sort)}
              </option>
            ))
          : CATALOG_SORTS[type].map((sort) => (
              <option key={sort} value={sort}>
                {catalogSortLabel(sort, imdbConfigured)}
              </option>
            ))}
      </FilterSelect>
      {usingChart ? (
        <button
          type="button"
          aria-label={
            direction === 'asc' ? strings.browse.sortAscending : strings.browse.sortDescending
          }
          onClick={onToggleDirection}
          className="grid size-10 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-bg-hover hover:text-text focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
        >
          {direction === 'asc' ? (
            <ArrowUpNarrowWide size={15} aria-hidden="true" />
          ) : (
            <ArrowDownWideNarrow size={15} aria-hidden="true" />
          )}
        </button>
      ) : null}
    </div>
  );
}

export function BrowseScreen({
  type,
  title,
  description,
  baseFilters,
}: BrowseScreenProps): React.JSX.Element {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { settings } = useSettings();
  const state = useMemo(() => readBrowseState(params, { type }), [params, type]);

  const commit = (next: BrowseState): void => {
    setParams(writeBrowseState(next), { replace: true });
  };
  const update = (patch: Partial<BrowseState>): void => {
    commit(updateBrowseState(state, patch));
  };

  const imdbStatus = useImdbStatus();
  const imdbConfigured = imdbStatus.data?.configured === true;
  const includeRating = !imdbStatus.isLoading && !imdbConfigured;
  const catalogFilters = toDiscoverQuery(state, type, {
    includeRating,
    ...(baseFilters === undefined ? {} : { base: baseFilters }),
  });
  const catalog = useBrowseCatalog(type, catalogFilters);
  const genres = useGenres(type);
  const providers = useWatchProviders(type, catalog.mode === 'live' && !catalog.isLoading);
  const progress = useProgressList();
  const ratings = useRatings();

  const chartEligible = baseFilters?.genre === undefined;
  const structural = hasStructuralFilters(state);
  const chart = useImdbChart(type, chartEligible);
  const sourceChoice = state.source ?? (chartEligible ? 'chart' : 'catalog');
  const usingChart =
    chartEligible && sourceChoice === 'chart' && !structural && chart.items.length > 0;

  const chartSort: BrowseSort =
    state.sort !== undefined && isChartSort(state.sort) ? state.sort : 'ranking';
  const catalogSort: BrowseSort =
    state.sort !== undefined && CATALOG_SORTS[type].includes(state.sort) ? state.sort : 'popular';
  const sortValue = usingChart ? chartSort : catalogSort;
  const direction: SortDirection = usingChart
    ? (state.dir ?? SORT_DEFAULT_DIRECTION[chartSort])
    : SORT_DEFAULT_DIRECTION[catalogSort];

  const imdb = useImdbRatings(catalog.items, imdbConfigured && !usingChart);
  const ratedItems = usingChart ? chart.items : applyImdbRatings(catalog.items, imdb.ratings);
  const ratingFloor = state.rating;
  const ratingFilterActive =
    ratingFloor !== undefined && !(!usingChart && imdbConfigured && imdb.isError);

  const progressMap = useMemo(() => {
    const map: Record<string, number> = {};
    for (const row of progress.rows) {
      const key = `${row.mediaType}:${row.tmdbId}`;
      const percent = Math.round(progressPercent(row));
      map[key] = Math.max(map[key] ?? 0, percent);
    }
    return map;
  }, [progress.rows]);

  const watchedKeys = useMemo(() => {
    const set = new Set<string>();
    for (const row of progress.rows) {
      if (isComplete(row.positionSeconds, row.durationSeconds)) {
        set.add(`${row.mediaType}:${row.tmdbId}`);
      }
    }
    return set;
  }, [progress.rows]);

  const dislikedKeys = useMemo(
    () =>
      new Set(
        ratings.rows
          .filter((row) => row.value === -1)
          .map((row) => `${row.mediaType}:${row.tmdbId}`),
      ),
    [ratings.rows],
  );

  const filteredItems = ratedItems.filter((item) => {
    if (catalog.mode === 'bundled') {
      if (state.genres.length > 0) {
        const hits = state.genres.filter((id) => item.genreIds.includes(id));
        const matches =
          state.genreMatch === 'all' ? hits.length === state.genres.length : hits.length > 0;
        if (!matches) return false;
      }
      if (state.excludeGenre !== undefined && item.genreIds.includes(state.excludeGenre)) {
        return false;
      }
      const itemYear = item.year === null ? Number.NaN : Number(item.year);
      if (state.year !== undefined && itemYear !== state.year) return false;
      if (
        state.decade !== undefined &&
        (!Number.isFinite(itemYear) || itemYear < state.decade || itemYear > state.decade + 9)
      ) {
        return false;
      }
    }
    if (ratingFilterActive && ratingFloor !== undefined) {
      if (usingChart || imdbConfigured) {
        return (
          (item.imdbRating ?? 0) >= ratingFloor &&
          (item.imdbVoteCount ?? 0) >= IMDB_MIN_FILTER_VOTES
        );
      }
      return item.voteAverage >= ratingFloor;
    }
    return true;
  });

  const sortedItems = usingChart
    ? sortChartItems(filteredItems, chartSort, direction)
    : imdbConfigured && catalogSort === 'top'
      ? [...filteredItems].sort((left, right) => (right.imdbRating ?? -1) - (left.imdbRating ?? -1))
      : filteredItems;

  const visibleItems = sortedItems.filter((item) => {
    const key = mediaKey(item);
    if (state.hideSeen && watchedKeys.has(key)) return false;
    if (state.hideDisliked && dislikedKeys.has(key)) return false;
    return true;
  });

  const hasMore = usingChart ? chart.hasMore : catalog.hasMore;
  const isFetchingMore = usingChart ? chart.isFetchingMore : catalog.isFetchingMore;
  const loadMore = usingChart ? chart.loadMore : catalog.loadMore;
  const ratingFilterPending =
    !usingChart && imdbConfigured && ratingFloor !== undefined && imdb.isLoading && !imdb.isError;
  const gridLoading = usingChart ? false : catalog.isLoading || ratingFilterPending;

  const activeCount =
    structuralFilterCount(state) + (state.hideSeen ? 1 : 0) + (state.hideDisliked ? 1 : 0);

  const localCount =
    structural ||
    usingChart ||
    (imdbConfigured && ratingFloor !== undefined) ||
    state.hideSeen ||
    state.hideDisliked ||
    catalog.mode !== 'live';
  const countLabel = localCount
    ? `${formatCount(visibleItems.length)}${hasMore ? '+' : ''} ${strings.search.resultsCount}`
    : `${formatCount(catalog.totalResults)} ${strings.search.resultsCount}`;

  const singleGenreName =
    state.genres.length === 1
      ? genres.data?.find((genre) => genre.id === state.genres[0])?.name
      : undefined;
  const resultsTitle =
    singleGenreName ??
    (baseFilters?.genre !== undefined
      ? title
      : type === 'tv'
        ? strings.browse.allSeries
        : strings.browse.allMovies);

  const [quickLook, setQuickLook] = useState<MediaSummary | null>(null);
  const [savedViews, setSavedViews] = useState<SavedBrowseView[]>(() => loadSavedViews(type));

  useEffect(() => {
    setSavedViews(loadSavedViews(type));
  }, [type]);

  const resultsRef = useRef<HTMLDivElement>(null);
  const signature = browseStateSignature(state);
  const lastSignature = useRef(signature);
  useEffect(() => {
    if (lastSignature.current === signature) return;
    lastSignature.current = signature;
    const element = resultsRef.current;
    if (element && typeof element.scrollIntoView === 'function') {
      element.scrollIntoView({
        block: 'start',
        behavior: settings.reduceMotion ? 'auto' : 'smooth',
      });
    }
  }, [signature, settings.reduceMotion]);

  const chooseSource = (next: 'chart' | 'catalog'): void => {
    if (next === 'chart') {
      commit({
        ...state,
        source: 'chart',
        sort: state.sort === 'newest' ? 'newest' : undefined,
      });
      return;
    }
    commit({
      ...state,
      source: 'catalog',
      sort: isChartOnlySort(state.sort) ? undefined : state.sort,
    });
  };

  const applyView = (view: SavedBrowseView): void => {
    commit(stateFromSavedView(view, type));
  };

  const saveView = (name: string): void => {
    const fallback = describeBrowseState(state, {
      genres: genres.data ?? [],
      providers: providers.data ?? [],
    });
    setSavedViews(saveBrowseView(type, name.trim().length > 0 ? name : fallback, state));
    toastSuccess(strings.browse.viewSaved);
  };

  const removeView = (id: string): void => {
    setSavedViews(removeSavedView(type, id));
    toastSuccess(strings.browse.viewRemoved);
  };

  const surprise = (): void => {
    if (visibleItems.length === 0) return;
    const pick = visibleItems[Math.floor(Math.random() * visibleItems.length)];
    if (!pick) return;
    navigate(`/title/${pick.mediaType}/${pick.id}`);
  };

  const chartHint = type === 'tv' ? strings.browse.chartHintTv : strings.browse.chartHintMovie;
  const chartSourceLabel = type === 'tv' ? strings.browse.tvMeter : strings.browse.movieMeter;
  const genreOptions: readonly Genre[] = genres.data ?? [];

  return (
    <section aria-label={title} className="mx-auto w-full max-w-content">
      {catalog.limited ? (
        <div
          role="status"
          className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 border-y border-border py-3"
        >
          <span className="text-caption font-semibold text-text">{strings.home.limitedTitle}</span>
          <p className="flex-1 text-small text-muted">{strings.home.limitedBody}</p>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => navigate('/settings?tab=connections')}
          >
            {strings.home.addKey}
          </Button>
        </div>
      ) : catalog.mode === 'error' ? (
        <div
          role="alert"
          className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 border-y border-warning/25 bg-warning/5 py-3"
        >
          <span className="text-caption font-semibold text-warning">
            {strings.home.failedTitle}
          </span>
          <p className="flex-1 text-small text-muted">{strings.home.failedBody}</p>
          <Button size="sm" variant="secondary" onClick={catalog.retry}>
            {strings.actions.retry}
          </Button>
        </div>
      ) : null}

      <PageHeader
        title={title}
        description={description}
        className="pb-6"
        actions={
          <Button
            variant="secondary"
            size="sm"
            onClick={surprise}
            disabled={visibleItems.length === 0}
          >
            <Shuffle size={15} aria-hidden="true" />
            {strings.browse.surprise}
          </Button>
        }
      />

      <BrowseSpotlight type={type} live={catalog.mode === 'live'} />

      {baseFilters?.genre === undefined ? (
        <GenrePills
          type={type}
          activeGenres={state.genres}
          onToggleGenre={(genreId) => {
            const next = state.genres.includes(genreId)
              ? state.genres.filter((id) => id !== genreId)
              : [...state.genres, genreId];
            update({ genres: next });
          }}
          onClearGenres={() => update({ genres: [] })}
        />
      ) : null}

      <BrowseRefine
        type={type}
        state={state}
        genres={genreOptions}
        providers={providers.data ?? []}
        imdbConfigured={imdbConfigured}
        activeCount={activeCount}
        savedViews={savedViews}
        onChange={update}
        onReset={() => commit(emptyBrowseState())}
        onApplyPreset={(preset: BrowsePreset) => commit(applyBrowsePreset(state, preset))}
        onApplyView={applyView}
        onSaveView={saveView}
        onDeleteView={removeView}
      />

      <div
        ref={resultsRef}
        className="mb-4 scroll-mt-40 border-b border-[var(--border)] py-3 md:scroll-mt-24"
      >
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <h2 className="truncate text-h3 font-semibold text-text">{resultsTitle}</h2>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {chartEligible && chart.items.length > 0 ? (
              <div className="flex items-center gap-1">
                <FilterChip pressed={!usingChart} onClick={() => chooseSource('catalog')}>
                  {strings.browse.sourceCatalog}
                </FilterChip>
                <FilterChip
                  pressed={usingChart}
                  disabled={structural}
                  title={structural ? strings.browse.chartUnavailableWithFilters : chartSourceLabel}
                  onClick={() => chooseSource('chart')}
                >
                  {strings.browse.sourceChart}
                </FilterChip>
              </div>
            ) : null}
            <SortControl
              usingChart={usingChart}
              type={type}
              value={sortValue}
              imdbConfigured={imdbConfigured}
              direction={direction}
              onChange={(next) => commit({ ...state, sort: next })}
              onToggleDirection={() =>
                commit({ ...state, dir: direction === 'asc' ? 'desc' : 'asc' })
              }
            />
            <p className="text-caption font-medium text-muted">{countLabel}</p>
            {usingChart ? (
              <p className="text-caption font-semibold text-text">{chartSourceLabel}</p>
            ) : null}
          </div>
        </div>
      </div>

      {usingChart ? (
        <p className="mb-5 text-caption text-faint">{chartHint}</p>
      ) : structural && chartEligible ? (
        <p className="mb-5 text-caption text-faint">{strings.browse.chartSearchNote}</p>
      ) : chartEligible && chart.isLoading ? (
        <p className="mb-5 text-caption text-faint">{strings.browse.chartLoading}</p>
      ) : imdbConfigured ? (
        <p className="mb-5 text-caption text-faint">{strings.browse.imdbHint}</p>
      ) : null}

      {chartEligible && chart.isError && !usingChart ? (
        <div role="status" className="mb-5 border-y border-border py-2 text-small text-muted">
          {strings.browse.chartFailed}
        </div>
      ) : null}

      {imdbConfigured && imdb.isError ? (
        <div role="status" className="mb-5 border-y border-border py-2 text-small text-muted">
          {strings.browse.imdbFailed}
        </div>
      ) : null}

      {gridLoading ? (
        <div role="status" aria-busy="true">
          <span className="sr-only">{strings.states.loading}</span>
          <Skeleton variant="card" count={12} />
        </div>
      ) : visibleItems.length === 0 &&
        hasMore &&
        (ratingFilterActive || state.hideSeen || state.hideDisliked) ? (
        <div role="status" className="border-y border-border py-14 text-center">
          <p className="text-body text-muted">
            {ratingFilterActive ? strings.browse.imdbNoMatches : strings.browse.hiddenPageEmpty}
          </p>
          <Button className="mt-4" variant="secondary" loading={isFetchingMore} onClick={loadMore}>
            {strings.actions.loadMore}
          </Button>
        </div>
      ) : visibleItems.length === 0 ? (
        <div role="status" className="border-y border-border py-16 text-center">
          <p className="text-body text-muted">
            {usingChart ? strings.browse.chartNoMatches : strings.states.noResults}
          </p>
          {activeCount > 0 ? (
            <Button className="mt-4" variant="secondary" onClick={() => commit(emptyBrowseState())}>
              {strings.actions.clearAll}
            </Button>
          ) : null}
        </div>
      ) : (
        <InfiniteMediaGrid
          items={visibleItems}
          hasMore={hasMore}
          isFetchingMore={isFetchingMore}
          onLoadMore={loadMore}
          showSampleBadge={usingChart ? false : catalog.mode !== 'live'}
          progress={progressMap}
          watched={watchedKeys}
          onQuickLook={setQuickLook}
          {...(!usingChart && catalog.nextPageError
            ? { loadMoreError: errorMessage(catalog.nextPageError), onRetry: catalog.loadMore }
            : {})}
        />
      )}

      <BackToTop />
      <QuickLookDialog item={quickLook} onClose={() => setQuickLook(null)} />
    </section>
  );
}
