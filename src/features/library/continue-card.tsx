import { Play, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Artwork } from '@/components/media/artwork';
import { Button } from '@/components/ui';
import { useTitleDetail } from '@/features/title/use-title';
import { isComplete } from '@/lib/playback/progress';
import { strings } from '@/lib/strings';
import { cn } from '@/lib/utils/cn';
import { initials } from '@/lib/utils/initials';
import { progressPercent } from './use-library';
import { resumePath } from './continue';
import type { ProgressRow } from '@/lib/db/types';

function watchedLabel(
  rows: readonly ProgressRow[],
  totalEpisodes: number | null | undefined,
): string | null {
  if (rows.length === 0 || rows[0]?.mediaType !== 'tv') return null;
  const watched = rows.filter((row) => isComplete(row.positionSeconds, row.durationSeconds)).length;
  if (watched <= 0) return null;
  return totalEpisodes && totalEpisodes > 0
    ? strings.title.watchedOf
        .replace('{watched}', String(watched))
        .replace('{total}', String(totalEpisodes))
    : strings.title.watchedOnly.replace('{watched}', String(watched));
}

function rowMeta(row: ProgressRow, year: string | null | undefined): string {
  const parts: string[] = [];
  if (year) parts.push(year);
  parts.push(row.mediaType === 'tv' ? strings.title.tvShow : strings.title.movie);
  if (row.mediaType === 'tv') parts.push(`S${row.season} · E${row.episode}`);
  return parts.join(' · ');
}

function ArtworkFallback({ title }: { title: string }): React.JSX.Element {
  return (
    <div aria-hidden="true" className="absolute inset-0 grid place-items-center bg-media-art">
      <span className="text-h2 font-bold text-media-ink/70">{initials(title)}</span>
    </div>
  );
}

function MediaProgress({
  percent,
  label,
  className,
}: {
  percent: number;
  label: string;
  className?: string | undefined;
}): React.JSX.Element {
  const value = Math.round(percent);

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
      className={cn('h-1 overflow-hidden rounded-full bg-media-ink/25', className)}
    >
      <div className="h-full rounded-full bg-media-ink" style={{ width: `${value}%` }} />
    </div>
  );
}

export function FeaturedContinue({
  row,
  rows,
  nextUp = false,
  onRemove,
  removing,
}: {
  row: ProgressRow;
  /** Every progress row for this title, used for the watched count. */
  rows: readonly ProgressRow[];
  /** Points at the episode after the last finished one, not saved playback. */
  nextUp?: boolean | undefined;
  onRemove: (rows: readonly ProgressRow[]) => void;
  removing: boolean;
}): React.JSX.Element {
  const detail = useTitleDetail(row.mediaType, row.tmdbId, true);
  const percent = progressPercent(row);
  const title = detail.data?.title ?? `${strings.library.forTitle}${row.tmdbId}`;
  const artworkPath = detail.data?.backdropPath ?? detail.data?.posterPath ?? null;
  const meta = rowMeta(row, detail.data?.year);
  const watched = watchedLabel(rows, detail.data?.numberOfEpisodes);

  if (detail.isLoading) {
    return (
      <div role="status" aria-busy="true">
        <span className="sr-only">{strings.states.loading}</span>
        <div className="skeleton-shimmer h-[280px] rounded-md sm:h-[340px]" />
      </div>
    );
  }

  return (
    <section
      aria-labelledby="library-up-next"
      className="relative overflow-hidden bg-media-surface"
    >
      <Artwork
        path={artworkPath}
        alt=""
        size="w780"
        srcSizes={['w780', 'w1280']}
        sizes="(min-width: 1024px) 1100px, 100vw"
        priority
        className="absolute inset-0"
        fallback={<ArtworkFallback title={title} />}
      />
      <div aria-hidden="true" className="absolute inset-0 bg-media-surface/40" />
      <div aria-hidden="true" className="absolute inset-0 media-scrim-bottom" />
      <div className="relative flex min-h-[300px] flex-col justify-end p-5 sm:min-h-[360px] sm:p-8">
        <p id="library-up-next" className="micro text-media-ink-faint">
          {strings.library.upNext}
        </p>
        <h2 className="text-shadow-hero mt-1 text-h2 text-media-ink">{title}</h2>
        <p className="mt-1 text-caption text-media-ink-muted">{meta}</p>
        {watched ? <p className="mt-1 text-caption text-media-ink-faint">{watched}</p> : null}
        {nextUp ? null : (
          <div className="mt-4 flex max-w-md items-center gap-3">
            <MediaProgress
              percent={percent}
              label={strings.title.episodeProgress}
              className="flex-1"
            />
            <span className="text-caption tabular-nums text-media-ink-muted">
              {Math.round(percent)}%
            </span>
          </div>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button asChild>
            <Link to={resumePath(row)}>
              <Play size={16} aria-hidden="true" fill="currentColor" />
              {nextUp ? strings.title.playNext : strings.library.resume}
            </Link>
          </Button>
          {nextUp ? null : (
            <Button
              variant="ghost"
              className="text-media-ink hover:bg-media-scrim hover:text-media-ink"
              loading={removing}
              onClick={() => onRemove(rows)}
            >
              {strings.library.removeProgress}
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}

/**
 * A landscape row for the home page's Continue watching column. It keeps the
 * same resume and remove targets as `ContinueCard` but trades the poster
 * overlay for a thumb + copy layout that stacks cleanly in a side panel.
 */
export function ContinueRow({
  row,
  rows,
  nextUp = false,
  onRemove,
  removing,
}: {
  row: ProgressRow;
  /** Every progress row for this title, used for the watched count. */
  rows: readonly ProgressRow[];
  /** Points at the episode after the last finished one, not saved playback. */
  nextUp?: boolean | undefined;
  onRemove: (rows: readonly ProgressRow[]) => void;
  removing: boolean;
}): React.JSX.Element {
  const detail = useTitleDetail(row.mediaType, row.tmdbId, true);
  const percent = progressPercent(row);
  const title = detail.data?.title ?? `${strings.library.forTitle}${row.tmdbId}`;
  const artworkPath = detail.data?.backdropPath ?? detail.data?.posterPath ?? null;
  const meta = rowMeta(row, detail.data?.year);
  const watched = watchedLabel(rows, detail.data?.numberOfEpisodes);

  if (detail.isLoading) {
    return (
      <div aria-hidden="true" className="flex items-center gap-3">
        <div className="skeleton-shimmer aspect-video w-28 shrink-0 rounded-md xl:w-36 2xl:w-44" />
        <div className="min-w-0 flex-1 space-y-2">
          <div className="skeleton-shimmer h-3 w-2/3 rounded-full" />
          <div className="skeleton-shimmer h-2.5 w-1/2 rounded-full" />
        </div>
      </div>
    );
  }

  return (
    <div className="group/row relative min-w-0">
      <Link
        to={resumePath(row)}
        className="flex items-center gap-3 rounded-lg p-1.5 transition-colors duration-[var(--dur-fast)] hover:bg-bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
      >
        <div className="relative aspect-video w-28 shrink-0 overflow-hidden rounded-md bg-media-art xl:w-36 2xl:w-44">
          <Artwork
            path={artworkPath}
            alt=""
            size="w300"
            srcSizes={['w300', 'w500']}
            sizes="(min-width: 1536px) 176px, (min-width: 1280px) 144px, 112px"
            className="absolute inset-0"
            fallback={<ArtworkFallback title={title} />}
          />
          <div aria-hidden="true" className="absolute inset-0 media-scrim-bottom" />
          <span aria-hidden="true" className="absolute inset-0 grid place-items-center">
            <span className="grid size-8 place-items-center rounded-full border border-media-border-strong bg-media-scrim text-media-ink backdrop-blur">
              <Play size={13} fill="currentColor" className="translate-x-px" />
            </span>
          </span>
          {nextUp ? null : (
            <MediaProgress
              percent={percent}
              label={strings.title.episodeProgress}
              className="absolute inset-x-2 bottom-2"
            />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 text-small font-medium leading-snug text-text xl:text-body">
            {title}
          </p>
          <p className="mt-0.5 truncate text-caption text-muted">{meta}</p>
          {watched ? <p className="truncate text-caption text-faint">{watched}</p> : null}
          <p className={cn('mt-1 text-caption', nextUp ? 'font-medium text-accent' : 'text-faint')}>
            {nextUp ? strings.library.upNext : `${Math.round(percent)}%`}
          </p>
        </div>
      </Link>
      {nextUp ? null : (
        <button
          type="button"
          aria-label={`${strings.library.removeProgress}: ${title}`}
          disabled={removing}
          onClick={() => onRemove(rows)}
          className="absolute end-1 top-1 grid size-8 place-items-center rounded-full bg-media-scrim text-media-ink opacity-0 backdrop-blur transition-opacity duration-[var(--dur-fast)] hover:bg-media-scrim-strong focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-media-ink disabled:opacity-50 group-hover/row:opacity-100 pointer-coarse:opacity-100"
        >
          <X size={14} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

export function ContinueCard({
  row,
  rows,
  nextUp = false,
  onRemove,
  removing,
}: {
  row: ProgressRow;
  /** Every progress row for this title, used for the watched count. */
  rows: readonly ProgressRow[];
  /** Points at the episode after the last finished one, not saved playback. */
  nextUp?: boolean | undefined;
  onRemove: (rows: readonly ProgressRow[]) => void;
  removing: boolean;
}): React.JSX.Element {
  const detail = useTitleDetail(row.mediaType, row.tmdbId, true);
  const percent = progressPercent(row);
  const title = detail.data?.title ?? `${strings.library.forTitle}${row.tmdbId}`;
  const artworkPath = detail.data?.backdropPath ?? detail.data?.posterPath ?? null;
  const meta = rowMeta(row, detail.data?.year);
  const watched = watchedLabel(rows, detail.data?.numberOfEpisodes);

  if (detail.isLoading) {
    return (
      <div aria-hidden="true" className="space-y-2">
        <div className="skeleton-shimmer aspect-video rounded-md" />
        <div className="skeleton-shimmer h-3 w-2/3 rounded-full" />
      </div>
    );
  }

  return (
    <div className="group relative min-w-0">
      <Link
        to={resumePath(row)}
        className="block rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-media-ink focus-visible:ring-offset-2 focus-visible:ring-offset-media-surface"
      >
        <div className="relative aspect-video overflow-hidden rounded-md bg-media-art">
          <Artwork
            path={artworkPath}
            alt=""
            size="w500"
            srcSizes={['w500', 'w780']}
            sizes="(min-width: 1280px) 380px, (min-width: 640px) 45vw, 92vw"
            className="absolute inset-0 transition-transform duration-[var(--dur-slow)] group-hover:scale-[1.03] group-focus-within:scale-[1.03]"
            fallback={<ArtworkFallback title={title} />}
          />
          <div aria-hidden="true" className="absolute inset-0 media-scrim-bottom" />
          <span aria-hidden="true" className="absolute inset-0 grid place-items-center">
            <span className="grid size-11 place-items-center rounded-full border border-media-border-strong bg-media-scrim text-media-ink opacity-0 backdrop-blur transition-opacity duration-[var(--dur-base)] group-hover:opacity-100 group-focus-within:opacity-100 pointer-coarse:opacity-100">
              <Play size={16} fill="currentColor" className="translate-x-px" />
            </span>
          </span>
          <div className="absolute inset-x-3 bottom-3">
            <p className="truncate text-body font-strong text-media-ink">{title}</p>
            <p className="mt-0.5 truncate text-caption text-media-ink-muted">{meta}</p>
            {watched ? (
              <p className="truncate text-caption text-media-ink-faint">{watched}</p>
            ) : null}
            {nextUp ? (
              <p className="mt-1.5 text-caption font-medium text-media-ink-muted">
                {strings.library.upNext}
              </p>
            ) : (
              <div className="mt-2 flex items-center gap-2">
                <MediaProgress
                  percent={percent}
                  label={strings.title.episodeProgress}
                  className="flex-1"
                />
                <span className="text-caption tabular-nums text-media-ink-faint">
                  {Math.round(percent)}%
                </span>
              </div>
            )}
          </div>
        </div>
      </Link>
      {nextUp ? null : (
        <button
          type="button"
          aria-label={`${strings.library.removeProgress}: ${title}`}
          disabled={removing}
          onClick={() => onRemove(rows)}
          className="absolute end-2 top-2 grid size-9 place-items-center rounded-full border border-media-border-strong bg-media-scrim text-media-ink backdrop-blur transition-opacity duration-[var(--dur-fast)] hover:bg-media-scrim-strong focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-media-ink disabled:opacity-50 pointer-fine:opacity-0 group-hover:opacity-100"
        >
          <X size={15} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
