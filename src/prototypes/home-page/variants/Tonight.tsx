import { useRef, useState, type KeyboardEvent } from 'react';
import { Play } from 'lucide-react';
import { strings } from '@/lib/strings';
import { cn } from '@/lib/utils/cn';
import {
  CATALOG_RAILS,
  CONTINUE_WATCHING,
  MY_LIST,
  filterByGenre,
  titleKey,
  type ContinueSample,
  type HomeTitle,
} from '../sample-data';
import { GenrePills, PosterArt, SampleBadge, SaveButton, SectionHeader, useSavedTitles } from '../shared';

interface TonightRow {
  key: string;
  title: HomeTitle;
  detail: string;
  progressPercent?: number;
  remainingMinutes?: number;
  href: string;
  resumeHref?: string;
}

export function Tonight(): React.JSX.Element {
  const [activeGenre, setActiveGenre] = useState<number | undefined>(undefined);
  const [activeRow, setActiveRow] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const { isSaved, toggle } = useSavedTitles(MY_LIST.map(titleKey));

  const continueRows: TonightRow[] = CONTINUE_WATCHING.map((entry: ContinueSample) => ({
    key: `continue-${titleKey(entry.title)}`,
    title: entry.title,
    detail: entry.detail,
    progressPercent: entry.progressPercent,
    remainingMinutes: entry.remainingMinutes,
    href: `/title/${entry.title.mediaType}/${entry.title.id}`,
    resumeHref: `/watch/${entry.title.mediaType}-${entry.title.id}`,
  }));

  const tonightSource = CATALOG_RAILS[0]?.items ?? [];
  const tonightRows: TonightRow[] = filterByGenre(tonightSource, activeGenre)
    .slice(0, 8)
    .map((title) => ({
      key: `tonight-${titleKey(title)}`,
      title,
      detail: title.genres.slice(0, 2).join(' · ') || title.mediaType,
      href: `/title/${title.mediaType}/${title.id}`,
    }));

  const myListRows: TonightRow[] = filterByGenre(MY_LIST, activeGenre).map((title) => ({
    key: `list-${titleKey(title)}`,
    title,
    detail: title.genres.slice(0, 2).join(' · ') || title.mediaType,
    href: `/title/${title.mediaType}/${title.id}`,
  }));

  const rows = [...continueRows, ...tonightRows];
  const clampedRow = Math.min(activeRow, Math.max(rows.length - 1, 0));

  const scrollToRow = (index: number): void => {
    const el = listRef.current?.querySelector<HTMLElement>(`#proto-row-${index}`);
    el?.scrollIntoView({ block: 'nearest' });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      const next = Math.min(clampedRow + 1, rows.length - 1);
      setActiveRow(next);
      scrollToRow(next);
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      const prev = Math.max(clampedRow - 1, 0);
      setActiveRow(prev);
      scrollToRow(prev);
      return;
    }
    if (event.key === 'Home') {
      event.preventDefault();
      setActiveRow(0);
      scrollToRow(0);
      return;
    }
    if (event.key === 'End') {
      event.preventDefault();
      const last = rows.length - 1;
      setActiveRow(last);
      scrollToRow(last);
    }
  };

  return (
    <section aria-label={strings.nav.home} className="mx-auto w-full max-w-content px-page pb-24 pt-20">
      <h1 className="sr-only">{strings.nav.home}</h1>

      <header className="proto-enter mb-8 max-w-[60ch]">
        <h2 className="text-page-title font-semibold text-text">{strings.home.findTonight}</h2>
        <p className="mt-3 text-body text-muted">{strings.home.pickUp}</p>
      </header>

      {/* Continue watching + tonight, list-first */}
      <section className="mb-10" aria-label={strings.home.continueWatching}>
        <SectionHeader title={strings.home.continueWatching} seeAllTo="/library?tab=continue" />
        <div
          ref={listRef}
          role="listbox"
          aria-label={strings.home.findTonight}
          aria-activedescendant={`proto-row-${clampedRow}`}
          tabIndex={0}
          onKeyDown={onKeyDown}
          className="divide-y divide-border border-y border-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          {rows.map((row, index) => (
            <Row
              key={row.key}
              row={row}
              id={`proto-row-${index}`}
              selected={index === clampedRow}
              saved={isSaved(titleKey(row.title))}
              onSelect={() => setActiveRow(index)}
              onToggleSave={() => toggle(titleKey(row.title))}
            />
          ))}
        </div>
      </section>

      {/* Genre filter */}
      <section className="mb-10" aria-label={strings.home.findByGenre}>
        <h2 className="mb-4 text-h3 font-semibold leading-7 text-text">{strings.home.findByGenre}</h2>
        <GenrePills activeGenre={activeGenre} onSelectGenre={setActiveGenre} />
      </section>

      {/* My list */}
      <section className="mb-10 border-t border-border pt-8" aria-label={strings.home.myList}>
        <SectionHeader title={strings.home.myList} seeAllTo="/library" />
        <div className="divide-y divide-border border-y border-border" role="list">
          {myListRows.map((row) => (
            <Row
              key={row.key}
              row={row}
              selected={false}
              saved={isSaved(titleKey(row.title))}
              onToggleSave={() => toggle(titleKey(row.title))}
            />
          ))}
        </div>
      </section>
    </section>
  );
}

function Row({
  row,
  id,
  selected,
  saved,
  onSelect,
  onToggleSave,
}: {
  row: TonightRow;
  id?: string;
  selected: boolean;
  saved: boolean;
  onSelect?: () => void;
  onToggleSave: () => void;
}): React.JSX.Element {
  const hasProgress = typeof row.progressPercent === 'number';

  return (
    <article
      id={id}
      role={id ? 'option' : 'listitem'}
      aria-selected={id ? selected : undefined}
      onClick={onSelect}
      className={cn(
        'proto-enter flex items-center gap-4 px-1 py-3 transition-colors',
        selected ? 'bg-accent-soft' : 'hover:bg-bg-hover',
      )}
    >
      <a href={row.href} className="block w-16 shrink-0" aria-label={row.title.title}>
        <div className="overflow-hidden rounded-sm">
          <PosterArt title={row.title.title} rounded="rounded-sm" />
        </div>
      </a>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <a href={row.href} className="text-body font-medium text-text">
            {row.title.title}
          </a>
          <SampleBadge />
          <span className="text-caption font-medium text-faint">
            {row.title.mediaType === 'tv' ? strings.title.tvShow : strings.title.movie}
          </span>
          {row.title.year ? <span className="text-caption text-faint">{row.title.year}</span> : null}
        </div>
        <p className="mt-1 truncate text-caption text-muted">{row.detail}</p>

        {hasProgress ? (
          <div className="mt-2 flex max-w-md items-center gap-3">
            <span className="h-1 flex-1 rounded-full bg-bg-hover">
              <span className="block h-full rounded-full bg-accent" style={{ width: `${row.progressPercent ?? 0}%` }} />
            </span>
            <span className="text-caption font-medium tabular-nums text-muted">
              {row.progressPercent}%
            </span>
            {typeof row.remainingMinutes === 'number' ? (
              <span className="text-caption text-faint">{row.remainingMinutes} min left</span>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {row.resumeHref ? (
          <a
            href={row.resumeHref}
            className="proto-press inline-flex h-control-md items-center gap-2 rounded-full bg-accent px-4 text-caption font-semibold text-inverse hover:bg-accent-hover"
            aria-label={`${strings.actions.resume} ${row.title.title}`}
            onClick={(event) => event.stopPropagation()}
          >
            <Play size={14} aria-hidden="true" fill="currentColor" />
            {strings.actions.resume}
          </a>
        ) : (
          <a
            href={row.href}
            className="proto-press inline-flex h-control-md items-center rounded-full border border-border px-4 text-caption font-semibold text-text hover:bg-bg-hover"
            aria-label={`${strings.actions.details}: ${row.title.title}`}
            onClick={(event) => event.stopPropagation()}
          >
            {strings.actions.details}
          </a>
        )}
        <SaveButton saved={saved} onToggle={onToggleSave} title={row.title.title} className="hidden sm:grid" />
      </div>
    </article>
  );
}
