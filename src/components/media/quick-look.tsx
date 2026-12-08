import { Bookmark, BookmarkCheck, Check, Play, Star, ThumbsDown, ThumbsUp } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Artwork } from '@/components/media/artwork';
import { displayRating, formatVotes } from '@/components/media/rating';
import { Button, Dialog } from '@/components/ui';
import { playTargetPath } from '@/features/library/continue';
import {
  useEpisodeWatchState,
  useLibraryToggle,
  useProgressList,
  useRating,
} from '@/features/library/use-library';
import { useTitleDetail } from '@/features/title/use-title';
import { TrailerButton } from '@/features/title/trailer-dialog';
import { selectTrailer } from '@/lib/api/tmdb/mappers';
import { isComplete } from '@/lib/playback/progress';
import { strings } from '@/lib/strings';
import type { MediaSummary } from '@/lib/types';
import { cn } from '@/lib/utils/cn';
import { initials } from '@/lib/utils/initials';

function runtimeText(minutes: number | null | undefined): string | null {
  if (minutes === null || minutes === undefined || minutes <= 0) return null;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest}m`;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

function QuickLookBody({ item }: { item: MediaSummary }): React.JSX.Element {
  const detail = useTitleDetail(item.mediaType, item.id, true);
  const progress = useProgressList();
  const rating = useRating(item.mediaType, item.id);
  const library = useLibraryToggle(item);
  const watchState = useEpisodeWatchState();
  const data = detail.data ?? null;
  const summary = data ?? item;

  const score = displayRating(summary, null);
  const typeLabel = item.mediaType === 'tv' ? strings.title.tvShow : strings.title.movie;
  const lengthLabel = runtimeText(data?.runtime);
  const genres = (data?.genres ?? []).slice(0, 4);
  const trailer = selectTrailer(data?.videos ?? []);
  const movieWatched =
    item.mediaType === 'movie' &&
    progress.rows.some(
      (row) =>
        row.mediaType === 'movie' &&
        row.tmdbId === item.id &&
        isComplete(row.positionSeconds, row.durationSeconds),
    );
  const href = playTargetPath(item, data ?? undefined, progress.rows);
  const meta = [summary.year, typeLabel, lengthLabel, data?.certification ?? null]
    .filter((part): part is string => Boolean(part))
    .join(' · ');

  const toggleWatched = (): void => {
    if (item.mediaType !== 'movie') return;
    const duration = Math.max(1, Math.round((data?.runtime ?? 120) * 60));
    void watchState
      .setWatched({
        mediaType: 'movie',
        tmdbId: item.id,
        season: 0,
        episode: 0,
        watched: !movieWatched,
        durationSeconds: movieWatched ? undefined : duration,
      })
      .then(() => {
        if (!movieWatched) {
          void library.setStatus('completed', 'user').catch(() => undefined);
        } else if (library.status === 'completed') {
          void library.setStatus('watching', 'user').catch(() => undefined);
        }
      });
  };

  return (
    <div className="grid gap-5 sm:grid-cols-[152px_minmax(0,1fr)]">
      <div className="relative aspect-[2/3] overflow-hidden rounded-md bg-media-art">
        <Artwork
          path={summary.posterPath}
          alt=""
          size="w342"
          srcSizes={['w342', 'w500']}
          sizes="152px"
          fallback={
            <span
              aria-hidden="true"
              className="absolute inset-0 grid place-items-center text-h2 font-bold text-media-ink/70"
            >
              {initials(summary.title)}
            </span>
          }
        />
      </div>

      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-small text-[var(--text-muted)]">
          <span>{meta}</span>
          {score ? (
            <span className="inline-flex items-center gap-1">
              <Star
                size={12}
                aria-hidden="true"
                fill="currentColor"
                className="text-[var(--star)]"
              />
              <span className="font-medium text-[var(--text)]">{score.value.toFixed(1)}</span>
              <span className="text-[var(--text-faint)]">{score.label}</span>
              {score.votes > 0 ? (
                <span className="text-[var(--text-faint)]">{formatVotes(score.votes)}</span>
              ) : null}
            </span>
          ) : null}
          {detail.isLoading ? (
            <span className="skeleton-shimmer inline-block h-3 w-24 rounded-full" />
          ) : null}
        </div>

        {genres.length > 0 ? (
          <ul
            className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-caption text-muted"
            aria-label={strings.browse.genre}
          >
            {genres.map((genre) => (
              <li key={genre.id}>{genre.name}</li>
            ))}
          </ul>
        ) : null}

        {data?.collection ? (
          <Link
            to={`/collection/${data.collection.id}`}
            className="mt-3 inline-flex text-caption font-medium text-muted underline-offset-4 transition-colors hover:text-text hover:underline"
          >
            {strings.collection.partOf.replace('{name}', data.collection.name)}
          </Link>
        ) : null}

        {summary.overview ? (
          <p className="mt-3 line-clamp-6 text-small leading-6 text-[var(--text-muted)]">
            {summary.overview}
          </p>
        ) : null}

        <div className="mt-5 flex flex-wrap items-center gap-2">
          <Button asChild>
            <Link to={href}>
              <Play size={16} aria-hidden="true" fill="currentColor" />
              {strings.actions.play}
            </Link>
          </Button>
          <Button asChild variant="secondary">
            <Link to={`/title/${item.mediaType}/${item.id}`}>{strings.actions.details}</Link>
          </Button>
          <TrailerButton trailer={trailer} title={summary.title} />
          <Button
            variant="ghost"
            aria-label={library.inList ? strings.actions.removeFromList : strings.actions.addToList}
            aria-pressed={library.inList}
            disabled={library.pending}
            onClick={() => void library.toggle()}
          >
            {library.inList ? (
              <BookmarkCheck size={17} aria-hidden="true" />
            ) : (
              <Bookmark size={17} aria-hidden="true" />
            )}
            {library.inList ? strings.actions.remove : strings.actions.addToList}
          </Button>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            aria-label={strings.actions.like}
            aria-pressed={rating.value === 1}
            disabled={rating.pending}
            onClick={() => void rating.set(1)}
            className={cn(
              'grid size-9 place-items-center rounded-full transition-colors',
              rating.value === 1
                ? 'bg-text text-inverse'
                : 'text-muted hover:bg-bg-hover hover:text-text',
            )}
          >
            <ThumbsUp size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label={strings.actions.dislike}
            aria-pressed={rating.value === -1}
            disabled={rating.pending}
            onClick={() => void rating.set(-1)}
            className={cn(
              'grid size-9 place-items-center rounded-full transition-colors',
              rating.value === -1
                ? 'bg-text text-inverse'
                : 'text-muted hover:bg-bg-hover hover:text-text',
            )}
          >
            <ThumbsDown size={15} aria-hidden="true" />
          </button>
          {item.mediaType === 'movie' ? (
            <Button
              variant="ghost"
              size="sm"
              aria-pressed={movieWatched}
              disabled={watchState.pending}
              onClick={toggleWatched}
            >
              <Check size={15} aria-hidden="true" />
              {movieWatched ? strings.actions.markUnwatched : strings.actions.markWatched}
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/** In-grid peek: enough detail to decide without a page navigation. */
export function QuickLookDialog({
  item,
  onClose,
}: {
  item: MediaSummary | null;
  onClose: () => void;
}): React.JSX.Element {
  const subtitle = item
    ? [item.year, item.mediaType === 'tv' ? strings.title.tvShow : strings.title.movie]
        .filter((part): part is string => Boolean(part))
        .join(' · ')
    : '';

  return (
    <Dialog
      open={item !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={item?.title ?? ''}
      {...(subtitle ? { description: subtitle } : {})}
    >
      {item ? <QuickLookBody item={item} /> : null}
    </Dialog>
  );
}
