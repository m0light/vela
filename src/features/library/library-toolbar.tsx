import { ChevronDown, ChevronRight, Search, Trash2, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button, Input } from '@/components/ui';
import { useProfile } from '@/lib/profile/provider';
import { strings } from '@/lib/strings';
import type { LibraryStatus } from '@/lib/db/types';
import { libraryStatusLabel } from './status-label';

export type LibrarySort = 'recent' | 'title' | 'type';
export type LibraryTypeFilter = 'all' | 'movie' | 'tv';
export type LibraryStatusFilter = 'all' | LibraryStatus;

const STATUS_FILTERS: readonly LibraryStatusFilter[] = [
  'all',
  'planned',
  'watching',
  'completed',
  'dropped',
];

export function LibraryStatusFilters({
  value,
  onChange,
  counts,
}: {
  value: LibraryStatusFilter;
  onChange: (value: LibraryStatusFilter) => void;
  counts: Record<LibraryStatus, number>;
}): React.JSX.Element {
  return (
    <div
      role="group"
      aria-label={strings.library.statuses.filterLabel}
      className="flex flex-wrap gap-2"
    >
      {STATUS_FILTERS.map((filter) => {
        const active = value === filter;
        const label =
          filter === 'all' ? strings.library.statuses.all : libraryStatusLabel(filter, 'tv');
        const count = filter === 'all' ? undefined : counts[filter];
        return (
          <button
            key={filter}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(filter)}
            className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-caption font-strong transition-colors duration-[var(--dur-fast)] ${
              active ? 'bg-text text-inverse' : 'text-muted hover:bg-bg-hover hover:text-text'
            }`}
          >
            {label}
            {count !== undefined ? (
              <span className={`tabular-nums ${active ? 'text-inverse/70' : 'text-faint'}`}>
                {count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

/** Profile context for the page header; the whole pill switches to profile settings. */
export function LibraryProfilePill(): React.JSX.Element | null {
  const { activeProfile } = useProfile();
  if (!activeProfile) return null;

  return (
    <Link
      to="/settings?tab=profiles"
      title={strings.library.manageProfile}
      className="group flex max-w-full items-center gap-3 rounded-full py-1.5 ps-1.5 pe-3 transition-colors duration-[var(--dur-fast)] hover:bg-bg-hover"
    >
      <span
        aria-hidden="true"
        className="grid size-9 shrink-0 place-items-center rounded-full bg-[image:var(--avatar-gradient)] text-small font-semibold text-media-ink"
      >
        {activeProfile.name.slice(0, 1).toUpperCase()}
      </span>
      <span className="min-w-0">
        <span className="block text-micro text-faint">{strings.library.watchingAs}</span>
        <span className="block max-w-[10rem] truncate text-small font-strong text-text">
          {activeProfile.name}
        </span>
      </span>
      <ChevronRight
        size={15}
        aria-hidden="true"
        className="shrink-0 text-faint transition-colors group-hover:text-text rtl:rotate-180"
      />
    </Link>
  );
}

export function LibraryListToolbar({
  query,
  onQueryChange,
  sort,
  onSortChange,
  typeFilter,
  onTypeFilterChange,
  browseTo = '/movies',
}: {
  query: string;
  onQueryChange: (value: string) => void;
  sort: LibrarySort;
  onSortChange: (value: LibrarySort) => void;
  typeFilter: LibraryTypeFilter;
  onTypeFilterChange: (value: LibraryTypeFilter) => void;
  browseTo?: string | undefined;
}): React.JSX.Element {
  const sortOptions: readonly { value: LibrarySort; label: string }[] = [
    { value: 'recent', label: strings.library.sortRecent },
    { value: 'title', label: strings.library.sortTitle },
    { value: 'type', label: strings.library.sortType },
  ];

  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="relative min-w-0 flex-1 basis-56 sm:max-w-xs">
        <Search
          size={16}
          aria-hidden="true"
          className="pointer-events-none absolute start-0 top-1/2 -translate-y-1/2 text-faint"
        />
        <Input
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder={strings.library.filterPlaceholder}
          aria-label={strings.library.filterPlaceholder}
          className="h-10 rounded-none border-0 border-b border-border bg-transparent ps-7 pe-8 focus-visible:border-text focus-visible:ring-0"
        />
        {query ? (
          <button
            type="button"
            aria-label={strings.library.clearFilter}
            onClick={() => onQueryChange('')}
            className="absolute end-2 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-full text-muted transition-colors hover:bg-bg-hover hover:text-text"
          >
            <X size={14} aria-hidden="true" />
          </button>
        ) : null}
      </div>

      <span className="relative inline-flex shrink-0">
        <select
          aria-label={strings.library.filterType}
          value={typeFilter}
          onChange={(event) => onTypeFilterChange(event.target.value as LibraryTypeFilter)}
          className="h-control-lg cursor-pointer appearance-none rounded-none border-0 border-b border-border bg-transparent ps-0 pe-8 text-small text-text transition-colors duration-[var(--dur-fast)] hover:border-border-strong"
        >
          <option value="all">{strings.library.typeAll}</option>
          <option value="movie">{strings.library.typeMovies}</option>
          <option value="tv">{strings.library.typeSeries}</option>
        </select>
        <ChevronDown
          size={14}
          aria-hidden="true"
          className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-muted"
        />
      </span>

      <span className="relative inline-flex shrink-0">
        <select
          aria-label={strings.library.sortLabel}
          value={sort}
          onChange={(event) => onSortChange(event.target.value as LibrarySort)}
          className="h-control-lg cursor-pointer appearance-none rounded-none border-0 border-b border-border bg-transparent ps-0 pe-8 text-small text-text transition-colors duration-[var(--dur-fast)] hover:border-border-strong"
        >
          {sortOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDown
          size={14}
          aria-hidden="true"
          className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-muted"
        />
      </span>

      <Button asChild variant="secondary" className="ms-auto">
        <Link to={browseTo}>{strings.library.browse}</Link>
      </Button>
    </div>
  );
}

export function LibraryHistoryToolbar({
  count,
  onClear,
}: {
  count: number;
  onClear: () => void;
}): React.JSX.Element {
  const countLabel =
    count === 1
      ? strings.library.historyEventsOne
      : strings.library.historyEventsMany.replace('{count}', String(count));

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-caption text-muted">{countLabel}</p>
      <Button size="sm" variant="ghost" className="text-danger hover:text-danger" onClick={onClear}>
        <Trash2 size={15} aria-hidden="true" />
        {strings.library.clearHistory}
      </Button>
    </div>
  );
}
