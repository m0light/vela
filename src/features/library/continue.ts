import { useQueries } from '@tanstack/react-query';
import { useMemo } from 'react';
import { isComplete } from '@/lib/playback/progress';
import { isContinueStatus } from '@/lib/library/status';
import type { LibraryItem, ProgressRow } from '@/lib/db/types';
import type { MediaDetail, MediaSummary } from '@/lib/types';
import { nextEpisodeTarget } from '@/features/title/seasons';
import { titleDetailOptions, useCatalogLocale } from '@/features/title/use-title';
import { useIncludeAdult } from '@/lib/settings/use-include-adult';

/**
 * Continue is about titles, not individual episode rows. Watching three
 * episodes of one show should produce one card, pointing at the newest
 * unfinished episode, with finished rows kept for the watched count.
 */
export interface ContinueGroup {
  key: string;
  /** Newest unfinished episode, when the title still has one. */
  primary?: ProgressRow | undefined;
  rows: ProgressRow[];
}

export interface ContinueEntry {
  key: string;
  row: ProgressRow;
  rows: ProgressRow[];
  /** True when every episode is finished and this points at the next one. */
  nextUp: boolean;
}

/**
 * The library status wins over raw progress. A title marked finished or
 * dropped keeps its episode rows, but it must not reappear in Continue.
 */
export function filterContinueRows(
  rows: readonly ProgressRow[],
  libraryRows: readonly LibraryItem[],
): ProgressRow[] {
  const statusByTitle = new Map(
    libraryRows.map((row) => [`${row.mediaType}:${row.tmdbId}`, row.status]),
  );
  return rows.filter((row) =>
    isContinueStatus(statusByTitle.get(`${row.mediaType}:${row.tmdbId}`)),
  );
}

export function groupContinueRows(rows: readonly ProgressRow[]): ContinueGroup[] {
  const groups = new Map<string, ProgressRow[]>();
  for (const row of rows) {
    const key = `${row.mediaType}:${row.tmdbId}`;
    const existing = groups.get(key);
    if (existing) existing.push(row);
    else groups.set(key, [row]);
  }

  return [...groups.entries()].map(([key, groupRows]) => ({
    key,
    primary: groupRows.find((row) => !isComplete(row.positionSeconds, row.durationSeconds)),
    rows: groupRows,
  }));
}

/**
 * Resolves each grouped title into the row Continue should play. A finished
 * show advances to its next episode; a finished film has nothing to continue.
 */
export function buildContinueEntries(
  groups: readonly ContinueGroup[],
  details: readonly (MediaDetail | undefined)[],
): ContinueEntry[] {
  const entries: ContinueEntry[] = [];

  groups.forEach((group, index) => {
    if (group.primary) {
      entries.push({
        key: group.key,
        row: group.primary,
        rows: group.rows,
        nextUp: false,
      });
      return;
    }

    const latest = group.rows[0];
    const detail = details[index];
    if (!latest || !detail || detail.mediaType !== 'tv') return;

    const next = nextEpisodeTarget(detail.seasons, latest.season, latest.episode);
    if (!next) return;

    entries.push({
      key: group.key,
      row: {
        ...latest,
        season: next.season,
        episode: next.episode,
        positionSeconds: 0,
        durationSeconds: 0,
      },
      rows: group.rows,
      nextUp: true,
    });
  });

  return entries;
}

/** Deep links resume in one click: movies open the player, shows open the episode. */
export function resumePath(row: ProgressRow): string {
  if (row.mediaType === 'tv') {
    return `/title/tv/${row.tmdbId}?season=${row.season}&episode=${row.episode}`;
  }
  return `/title/movie/${row.tmdbId}?play=1`;
}

/**
 * Where a Play button should send the viewer: the unfinished episode, the one
 * after it, the first episode of a fresh show, or the movie player. Samples
 * have no playback source, so they open their detail page instead.
 */
export function playTargetPath(
  item: Pick<MediaSummary, 'mediaType' | 'id' | 'isSample'>,
  detail: MediaDetail | undefined,
  rows: readonly ProgressRow[],
): string {
  const base = `/title/${item.mediaType}/${item.id}`;
  if (item.isSample) return base;
  if (item.mediaType === 'movie') return `${base}?play=1`;

  const latest = rows.find((row) => row.mediaType === 'tv' && row.tmdbId === item.id);
  let target: { season: number; episode: number } | null = null;

  if (latest) {
    target = !isComplete(latest.positionSeconds, latest.durationSeconds)
      ? { season: latest.season, episode: latest.episode }
      : detail
        ? nextEpisodeTarget(detail.seasons, latest.season, latest.episode)
        : null;
    // A finished show with nothing after it belongs on its detail page.
    if (!target) return base;
  } else {
    const first = detail?.seasons?.find((season) => season.seasonNumber > 0);
    target = first ? { season: first.seasonNumber, episode: 1 } : null;
  }

  return target ? `${base}?season=${target.season}&episode=${target.episode}` : base;
}

/**
 * Loads the details needed to decide each Continue card. `limit` caps the
 * number of titles the home rail resolves, so a long watch history cannot fan
 * out into a request per show.
 */
export function useContinueEntries(
  rows: readonly ProgressRow[],
  libraryRows: readonly LibraryItem[] = [],
  limit?: number,
): { entries: ContinueEntry[]; isLoading: boolean; isDetailLoading: boolean } {
  const locale = useCatalogLocale();
  const includeAdult = useIncludeAdult();

  const groups = useMemo(() => {
    const grouped = groupContinueRows(filterContinueRows(rows, libraryRows));
    return limit === undefined ? grouped : grouped.slice(0, limit);
  }, [rows, libraryRows, limit]);

  const queries = useQueries({
    queries: groups.map((group) => {
      const row = group.rows[0]!;
      return titleDetailOptions(row.mediaType, row.tmdbId, locale, includeAdult);
    }),
  });

  const entries = buildContinueEntries(
    groups,
    queries.map((query) => query.data ?? undefined),
  );
  const isDetailLoading = queries.some((query) => query.isLoading);
  const isLoading = groups.length > 0 && entries.length === 0 && isDetailLoading;

  return { entries, isLoading, isDetailLoading };
}
