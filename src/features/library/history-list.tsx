import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Artwork } from '@/components/media/artwork';
import { useTitleDetail } from '@/features/title/use-title';
import { appLocale } from '@/lib/i18n';
import { strings } from '@/lib/strings';
import { initials } from '@/lib/utils/initials';
import type { HistoryRow } from '@/lib/db/types';

interface HistoryGroup {
  key: string;
  label: string;
  rows: HistoryRow[];
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function localDayKey(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function dayLabel(key: string): string {
  const today = localDayKey(new Date().toISOString());
  if (key === today) return strings.library.historyToday;

  const yesterdayDate = new Date();
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  if (key === localDayKey(yesterdayDate.toISOString())) return strings.library.historyYesterday;

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!match) return key;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (Number.isNaN(date.getTime())) return key;
  try {
    return new Intl.DateTimeFormat(appLocale(), {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    }).format(date);
  } catch {
    return key;
  }
}

function formatTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(appLocale(), {
      hour: 'numeric',
      minute: '2-digit',
    }).format(date);
  } catch {
    return '';
  }
}

function groupHistory(rows: HistoryRow[]): HistoryGroup[] {
  const groups = new Map<string, HistoryGroup>();
  for (const row of rows) {
    const key = localDayKey(row.watchedAt);
    const existing = groups.get(key);
    if (existing) existing.rows.push(row);
    else groups.set(key, { key, label: dayLabel(key), rows: [row] });
  }
  return [...groups.values()];
}

function HistoryItem({ row }: { row: HistoryRow }): React.JSX.Element {
  const detail = useTitleDetail(row.mediaType, row.tmdbId, true);
  const title = detail.data?.title ?? `${strings.library.forTitle}${row.tmdbId}`;
  const thumbPath = detail.data?.backdropPath ?? detail.data?.posterPath ?? null;
  const type = row.mediaType === 'tv' ? strings.title.tvShow : strings.title.movie;
  const episode =
    row.mediaType === 'tv' && row.season > 0 ? `S${row.season} · E${row.episode}` : null;
  const time = formatTime(row.watchedAt);
  // Reopening a history entry should continue the same watch: TV deep links
  // pick the episode, and movies ask the title page to open the player.
  const query = row.mediaType === 'tv' ? `?season=${row.season}&episode=${row.episode}` : '?play=1';

  return (
    <li>
      <Link
        to={`/title/${row.mediaType}/${row.tmdbId}${query}`}
        className="group -mx-3 flex items-center gap-3 px-3 py-3 transition-colors duration-[var(--dur-fast)] hover:bg-bg-hover"
      >
        <div className="relative h-12 w-20 shrink-0 overflow-hidden rounded-sm bg-bg-raised">
          {detail.isLoading ? (
            <div aria-hidden="true" className="skeleton-shimmer h-full w-full" />
          ) : (
            <Artwork
              path={thumbPath}
              alt=""
              size="w300"
              srcSizes={['w300']}
              sizes="80px"
              fallback={
                <span
                  aria-hidden="true"
                  className="grid h-full place-items-center text-caption font-semibold text-faint"
                >
                  {initials(title)}
                </span>
              }
            />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate body-strong text-text">{title}</p>
          <p className="mt-0.5 truncate text-caption text-muted">
            {type}
            {episode ? ` · ${episode}` : ''}
            {time ? <span className="sm:hidden"> · {time}</span> : null}
          </p>
        </div>
        {time ? (
          <time
            dateTime={row.watchedAt}
            className="hidden shrink-0 text-caption tabular-nums text-faint sm:block"
          >
            {time}
          </time>
        ) : null}
        <ChevronRight
          size={15}
          aria-hidden="true"
          className="shrink-0 text-faint transition-colors group-hover:text-text rtl:rotate-180"
        />
      </Link>
    </li>
  );
}

/** Watch history grouped by local day, newest first. */
export function HistoryList({ rows }: { rows: HistoryRow[] }): React.JSX.Element {
  const groups = groupHistory(rows);

  return (
    <div className="space-y-7">
      {groups.map((group, index) => {
        const headingId = `history-day-${index}`;
        return (
          <section key={group.key} aria-labelledby={headingId}>
            <h2 id={headingId} className="micro text-faint">
              {group.label}
            </h2>
            <ul className="mt-2 divide-y divide-border border-t border-border">
              {group.rows.map((row) => (
                <HistoryItem key={row.id} row={row} />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
