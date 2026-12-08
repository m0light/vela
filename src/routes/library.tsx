import { Bookmark, Clock, Play, SearchX } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { MediaCard } from '@/components/media/media-card';
import {
  Button,
  Dialog,
  ErrorState,
  PageHeader,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  toastError,
  toastSuccess,
} from '@/components/ui';
import { ContinueCard, FeaturedContinue } from '@/features/library/continue-card';
import { HistoryList } from '@/features/library/history-list';
import { LibraryEmpty } from '@/features/library/library-empty';
import {
  LibraryContinueSkeleton,
  LibraryGridSkeleton,
  LibraryHistorySkeleton,
} from '@/features/library/library-skeleton';
import {
  LibraryHistoryToolbar,
  LibraryListToolbar,
  LibraryProfilePill,
  LibraryStatusFilters,
  type LibrarySort,
  type LibraryStatusFilter,
  type LibraryTypeFilter,
} from '@/features/library/library-toolbar';
import {
  libraryToSummary,
  progressPercent,
  useClearHistory,
  useHistory,
  useLibrary,
  useProgressList,
  useRemoveFromContinue,
} from '@/features/library/use-library';
import { useContinueEntries } from '@/features/library/continue';
import { libraryStatusLabel } from '@/features/library/status-label';
import { isComplete } from '@/lib/playback/progress';
import { isDormantStatus } from '@/lib/library/status';
import { strings } from '@/lib/strings';
import type { LibraryItem, LibraryStatus, ProgressRow } from '@/lib/db/types';

type LibraryTab = 'myList' | 'continue' | 'history';

function sortLibrary(rows: LibraryItem[], sort: LibrarySort): LibraryItem[] {
  const sorted = [...rows];
  switch (sort) {
    case 'title':
      sorted.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }));
      break;
    case 'type':
      sorted.sort(
        (a, b) =>
          a.mediaType.localeCompare(b.mediaType) ||
          a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }),
      );
      break;
    default:
      sorted.sort((a, b) => b.addedAt.localeCompare(a.addedAt));
  }
  return sorted;
}

function TabCount({ value }: { value: number }): React.JSX.Element {
  return (
    <span className="rounded-full bg-bg-raised px-1.5 py-0.5 text-micro tabular-nums text-muted group-data-[state=active]:bg-accent-soft group-data-[state=active]:text-text">
      {value}
    </span>
  );
}

function BrowseActions(): React.JSX.Element {
  return (
    <>
      <Button asChild>
        <Link to="/movies">{strings.library.browse}</Link>
      </Button>
      <Button asChild variant="secondary">
        <Link to="/tv">{strings.library.browseSeries}</Link>
      </Button>
    </>
  );
}

export default function LibraryPage(): React.JSX.Element {
  const [params, setParams] = useSearchParams();
  const requested = params.get('tab');
  const tab: LibraryTab =
    requested === 'continue' ? 'continue' : requested === 'history' ? 'history' : 'myList';
  const library = useLibrary();
  const progress = useProgressList();
  const history = useHistory();
  const removeFromContinue = useRemoveFromContinue();
  const clearHistory = useClearHistory();
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<LibrarySort>('recent');
  const [typeFilter, setTypeFilter] = useState<LibraryTypeFilter>('all');
  const [statusFilter, setStatusFilter] = useState<LibraryStatusFilter>('all');
  const [clearOpen, setClearOpen] = useState(false);

  const setTab = (value: string): void => {
    const next = new URLSearchParams(params);
    if (value === 'myList') next.delete('tab');
    else next.set('tab', value);
    setParams(next, { replace: true });
  };

  const statusCounts = useMemo(() => {
    const counts: Record<LibraryStatus, number> = {
      planned: 0,
      watching: 0,
      completed: 0,
      dropped: 0,
    };
    for (const row of library.rows) counts[row.status] += 1;
    return counts;
  }, [library.rows]);

  const visibleRows = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    const filtered = library.rows.filter((row) => {
      if (statusFilter !== 'all' && row.status !== statusFilter) return false;
      if (typeFilter !== 'all' && row.mediaType !== typeFilter) return false;
      return needle ? row.title.toLocaleLowerCase().includes(needle) : true;
    });
    return sortLibrary(filtered, sort);
  }, [library.rows, query, sort, typeFilter, statusFilter]);

  const progressByTitle = useMemo(() => {
    const map = new Map<string, ProgressRow>();
    for (const row of progress.rows) {
      const key = `${row.mediaType}:${row.tmdbId}`;
      if (!map.has(key)) map.set(key, row);
    }
    return map;
  }, [progress.rows]);

  const continueNow = useContinueEntries(progress.rows, library.rows);
  const continueEntries = continueNow.entries;
  const featured = continueEntries[0];
  const remaining = continueEntries.slice(1);
  const continuePending = continueNow.isLoading;

  const handleRemoveProgress = (rows: readonly ProgressRow[]): void => {
    const first = rows[0];
    if (!first) return;
    const libraryItem = library.rows.find(
      (row) => row.mediaType === first.mediaType && row.tmdbId === first.tmdbId,
    );
    const resumable = rows.filter((row) => !isComplete(row.positionSeconds, row.durationSeconds));
    if (resumable.length === 0 && !libraryItem) return;

    void (async () => {
      try {
        await removeFromContinue.remove(resumable, libraryItem);
        toastSuccess(strings.library.progressRemoved);
      } catch {
        toastError(strings.library.progressError);
      }
    })();
  };

  const handleClearHistory = async (): Promise<void> => {
    try {
      await clearHistory.clear();
      setClearOpen(false);
      toastSuccess(strings.library.historyCleared);
    } catch {
      toastError(strings.library.historyClearFailed);
    }
  };

  return (
    <section aria-label={strings.library.title} className="mx-auto w-full max-w-content">
      <PageHeader
        title={strings.library.title}
        description={strings.library.description}
        actions={<LibraryProfilePill />}
      />

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList aria-label={strings.library.title} className="mb-7 w-full sm:w-fit">
          <TabsTrigger
            value="myList"
            className="group inline-flex flex-1 items-center justify-center gap-1.5 px-2 sm:flex-none sm:gap-2 sm:px-4"
          >
            <Bookmark size={15} aria-hidden="true" className="shrink-0" />
            {strings.library.tabs.myList} <TabCount value={library.rows.length} />
          </TabsTrigger>
          <TabsTrigger
            value="continue"
            className="group inline-flex flex-1 items-center justify-center gap-1.5 px-2 sm:flex-none sm:gap-2 sm:px-4"
          >
            <Play size={15} aria-hidden="true" className="shrink-0" />
            {strings.library.tabs.continue} <TabCount value={continueEntries.length} />
          </TabsTrigger>
          <TabsTrigger
            value="history"
            className="group inline-flex flex-1 items-center justify-center gap-1.5 px-2 sm:flex-none sm:gap-2 sm:px-4"
          >
            <Clock size={15} aria-hidden="true" className="shrink-0" />
            {strings.library.tabs.history} <TabCount value={history.rows.length} />
          </TabsTrigger>
        </TabsList>

        <TabsContent value="myList" className="mt-0">
          {library.isLoading ? (
            <LibraryGridSkeleton />
          ) : library.error ? (
            <ErrorState
              size="page"
              description={strings.library.libraryError}
              onRetry={library.refetch}
            />
          ) : library.rows.length === 0 ? (
            <LibraryEmpty
              icon={<Bookmark size={22} aria-hidden="true" />}
              title={strings.library.emptyListTitle}
              description={strings.library.emptyListBody}
              actions={<BrowseActions />}
            />
          ) : (
            <div className="flex flex-col gap-6">
              <LibraryStatusFilters
                value={statusFilter}
                onChange={setStatusFilter}
                counts={statusCounts}
              />
              <LibraryListToolbar
                query={query}
                onQueryChange={setQuery}
                sort={sort}
                onSortChange={setSort}
                typeFilter={typeFilter}
                onTypeFilterChange={setTypeFilter}
              />
              {visibleRows.length === 0 ? (
                <LibraryEmpty
                  icon={<SearchX size={22} aria-hidden="true" />}
                  title={
                    statusFilter !== 'all' && !query.trim() && typeFilter === 'all'
                      ? strings.library.statuses.emptyTitle
                      : strings.library.noMatchesTitle
                  }
                  description={
                    statusFilter !== 'all' && !query.trim() && typeFilter === 'all'
                      ? strings.library.statuses.emptyBody.replace(
                          '{status}',
                          libraryStatusLabel(statusFilter, 'tv'),
                        )
                      : strings.library.noMatchesBody
                  }
                  actions={
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setQuery('');
                        setTypeFilter('all');
                        setStatusFilter('all');
                      }}
                    >
                      {typeFilter === 'all' && statusFilter === 'all'
                        ? strings.library.clearFilter
                        : strings.library.clearFilters}
                    </Button>
                  }
                />
              ) : (
                <div
                  role="list"
                  aria-label={strings.library.tabs.myList}
                  className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6"
                >
                  {visibleRows.map((entry) => {
                    const item = libraryToSummary(entry);
                    const row = progressByTitle.get(`${item.mediaType}:${item.id}`);
                    const percent =
                      row &&
                      !isDormantStatus(entry.status) &&
                      !isComplete(row.positionSeconds, row.durationSeconds)
                        ? progressPercent(row)
                        : null;
                    return (
                      <div key={`${item.mediaType}-${item.id}`} role="listitem">
                        <MediaCard
                          item={item}
                          watched={entry.status === 'completed'}
                          {...(percent !== null ? { progressPercent: percent } : {})}
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </TabsContent>

        <TabsContent value="continue" className="mt-0">
          {progress.isLoading || continuePending ? (
            <LibraryContinueSkeleton />
          ) : progress.error ? (
            <ErrorState
              size="page"
              description={strings.library.progressError}
              onRetry={progress.refetch}
            />
          ) : continueEntries.length === 0 ? (
            <LibraryEmpty
              icon={<Play size={22} aria-hidden="true" />}
              title={strings.library.emptyContinueTitle}
              description={strings.library.emptyContinueBody}
              actions={<BrowseActions />}
            />
          ) : (
            <div className="space-y-8">
              {featured ? (
                <FeaturedContinue
                  row={featured.row}
                  rows={featured.rows}
                  nextUp={featured.nextUp}
                  onRemove={handleRemoveProgress}
                  removing={removeFromContinue.pending}
                />
              ) : null}
              {remaining.length > 0 ? (
                <section aria-labelledby="library-keep-watching">
                  <h2 id="library-keep-watching" className="h3 text-text">
                    {strings.library.keepWatching}
                  </h2>
                  <div
                    role="list"
                    aria-label={strings.library.keepWatching}
                    className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3"
                  >
                    {remaining.map((entry) => (
                      <div key={entry.key} role="listitem">
                        <ContinueCard
                          row={entry.row}
                          rows={entry.rows}
                          nextUp={entry.nextUp}
                          onRemove={handleRemoveProgress}
                          removing={removeFromContinue.pending}
                        />
                      </div>
                    ))}
                  </div>
                </section>
              ) : null}
            </div>
          )}
        </TabsContent>

        <TabsContent value="history" className="mt-0">
          {history.isLoading ? (
            <LibraryHistorySkeleton />
          ) : history.error ? (
            <ErrorState
              size="page"
              description={strings.library.historyError}
              onRetry={history.refetch}
            />
          ) : history.rows.length === 0 ? (
            <LibraryEmpty
              icon={<Clock size={22} aria-hidden="true" />}
              title={strings.library.emptyHistoryTitle}
              description={strings.library.emptyHistoryBody}
              actions={<BrowseActions />}
            />
          ) : (
            <div className="space-y-5">
              <LibraryHistoryToolbar
                count={history.rows.length}
                onClear={() => setClearOpen(true)}
              />
              <HistoryList rows={history.rows} />
            </div>
          )}
        </TabsContent>
      </Tabs>

      <Dialog
        open={clearOpen}
        onOpenChange={setClearOpen}
        title={strings.library.clearHistory}
        description={strings.library.clearHistoryConfirm}
      >
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setClearOpen(false)}>
            {strings.actions.cancel}
          </Button>
          <Button
            variant="danger"
            loading={clearHistory.pending}
            onClick={() => void handleClearHistory()}
          >
            {strings.library.clearHistory}
          </Button>
        </div>
      </Dialog>
    </section>
  );
}
