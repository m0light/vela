import { useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import { Bookmark, BookmarkCheck, Check, ChevronRight, Info, Rotate3d, Star } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Artwork } from '@/components/media/artwork';
import { displayRating, formatVotes, type DisplayRating } from '@/components/media/rating';
import { FlipCard, ProgressBar, toastError, toastSuccess } from '@/components/ui';
import { useImdbRating } from '@/lib/api/imdb/hooks';
import { animeFormatLabel } from '@/lib/api/anilist/labels';
import { findSample, sampleDetail } from '@/lib/api/offline/catalog';
import { getTitle } from '@/lib/api/tmdb/endpoints';
import { qk } from '@/lib/api/query-keys';
import { useLibraryToggle } from '@/features/library/use-library';
import { useIncludeAdult } from '@/lib/settings/use-include-adult';
import { useSettings } from '@/lib/settings/use-settings';
import {
  holdPosterImage,
  posterHref,
  posterKey,
  predictPosterTarget,
  prefersReducedMotion,
  usePosterTransition,
} from '@/lib/transitions/poster-transition';
import { initials } from '@/lib/utils/initials';
import { cn } from '@/lib/utils/cn';
import type { MediaSummary } from '@/lib/types';
import { strings } from '@/lib/strings';

interface MediaCardProps {
  item: MediaSummary;
  showSampleBadge?: boolean;
  /** 0–100; renders a progress bar under the poster. */
  progressPercent?: number;
  /** Marks a title whose progress reached the end. */
  watched?: boolean;
  /** Opens the peek dialog without leaving the grid. */
  onQuickLook?: ((item: MediaSummary) => void) | undefined;
}

/** Reads a px design token; jsdom and missing tokens use the CSS default. */
function pixelToken(style: CSSStyleDeclaration, name: string, fallback: number): number {
  const value = Number.parseFloat(style.getPropertyValue(name));
  return Number.isFinite(value) ? value : fallback;
}

function CoverFront({
  item,
  showSampleBadge,
  progressPercent,
}: {
  item: MediaSummary;
  showSampleBadge: boolean;
  progressPercent?: number | undefined;
}): React.JSX.Element {
  return (
    <div className="relative h-full w-full">
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-br from-media-art via-media-art-deep to-media-surface"
      />
      <Artwork
        path={item.posterPath}
        alt=""
        size="w342"
        srcSizes={['w342', 'w500']}
        sizes="(max-width: 640px) 148px, 164px"
        className="absolute inset-0 transition-transform duration-[var(--dur-slow)] ease-out group-hover:scale-[1.05] group-focus-within:scale-[1.05]"
        fallback={
          <span
            aria-hidden="true"
            className="absolute inset-0 grid place-items-center px-4 text-center text-h2 font-bold text-media-ink/80"
          >
            {initials(item.title)}
          </span>
        }
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-t from-media-surface/70 via-transparent to-transparent"
      />
      {item.imdbRank ? (
        <span className="absolute start-2 top-2 z-raised rounded-full border border-media-border-strong bg-media-scrim px-2 py-0.5 text-micro font-semibold tabular-nums text-media-ink backdrop-blur">
          #{item.imdbRank}
        </span>
      ) : null}
      {showSampleBadge || item.isSample ? (
        <span className="absolute bottom-2 start-2 rounded-full bg-media-scrim px-2 py-0.5 text-micro font-semibold tracking-[0.1em] text-media-ink backdrop-blur">
          {strings.home.sample}
        </span>
      ) : null}
      {typeof progressPercent === 'number' && progressPercent > 0 ? (
        <ProgressBar
          value={progressPercent}
          label={strings.title.episodeProgress}
          tone="media"
          className="absolute inset-x-2 bottom-2"
        />
      ) : null}
    </div>
  );
}

function CoverBack({
  item,
  rating,
  typeLabel,
}: {
  item: MediaSummary;
  rating: DisplayRating | null;
  typeLabel: string;
}): React.JSX.Element {
  return (
    <div className="flex h-full flex-col p-4 pb-16 text-start">
      <div className="pe-10">
        <p className="micro text-media-ink-faint">{typeLabel}</p>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-caption text-media-ink-muted">
          {item.year ? <span>{item.year}</span> : null}
          {rating ? (
            <span className="inline-flex items-center gap-1">
              <Star size={11} aria-hidden="true" fill="currentColor" className="text-star" />
              <span className="font-medium text-media-ink">{rating.value.toFixed(1)}</span>
              <span className="text-media-ink-faint">{rating.label}</span>
              {rating.votes > 0 ? (
                <span className="text-media-ink-faint">{formatVotes(rating.votes)}</span>
              ) : null}
            </span>
          ) : null}
        </div>
      </div>
      <p className="mt-3 line-clamp-5 text-small text-media-ink-muted">
        {item.overview || strings.title.noOverview}
      </p>
    </div>
  );
}

/** Poster card. Falls back to initials when no artwork is available. */
export function MediaCard({
  item,
  showSampleBadge = false,
  progressPercent,
  watched = false,
  onQuickLook,
}: MediaCardProps): React.JSX.Element {
  const { settings } = useSettings();
  const includeAdult = useIncludeAdult();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const library = useLibraryToggle(item);
  const sample = findSample(item.mediaType, item.id);
  const [flipped, setFlipped] = useState(false);
  const coverRef = useRef<HTMLDivElement | null>(null);
  const beginPosterTransition = usePosterTransition((state) => state.begin);
  const href = posterHref(item.mediaType, item.id);

  /**
   * Hands the pressed poster to the shared-element layer. Returns false when
   * the visitor asked for less motion or the card has no measurable cover,
   * in which case the link navigates the ordinary way.
   */
  const startPosterTransition = (event: ReactMouseEvent): boolean => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      settings.reduceMotion ||
      prefersReducedMotion()
    ) {
      return false;
    }
    // Already on the destination: there is no shared-element journey to make.
    const current = window.location.hash.replace(/^#/, '').split('?')[0];
    if (current === href) return false;
    const cover = coverRef.current;
    if (!cover) return false;
    const bounds = cover.getBoundingClientRect();
    if (bounds.width < 1 || bounds.height < 1) return false;

    const image = cover.querySelector<HTMLImageElement>('img');
    const rootStyle = getComputedStyle(document.documentElement);
    const posterRadius = pixelToken(rootStyle, '--radius-md', 12);
    const main = document.getElementById('main-content');
    const mainRect = main?.getBoundingClientRect();
    const predicted = predictPosterTarget({
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      mainLeft: (mainRect?.left ?? 0) + (main?.clientLeft ?? 0),
      mainWidth: main?.clientWidth ?? window.innerWidth,
      contentTop: mainRect?.top ?? 0,
      gutter: pixelToken(rootStyle, '--page-gutter', 16),
      posterWidth: pixelToken(rootStyle, '--layout-poster-lg', 180),
      posterWidthLarge: pixelToken(rootStyle, '--layout-poster-xl', 220),
      posterWidthSmall: pixelToken(rootStyle, '--layout-poster-sm', 148),
      posterRadius,
      rtl: document.documentElement.dir === 'rtl',
    });
    beginPosterTransition({
      key: posterKey(item.mediaType, item.id),
      href,
      rect: {
        left: bounds.left,
        top: bounds.top,
        width: bounds.width,
        height: bounds.height,
      },
      radius: posterRadius,
      // Hold a decoded copy in the document until the overlay adopts it, so
      // the frame never flashes empty while the card unmounts.
      image: holdPosterImage(image),
      title: item.title,
      startedAt: performance.now(),
      predicted,
    });
    return true;
  };

  const openTitle = (event: ReactMouseEvent<HTMLDivElement>): void => {
    if ((event.target as HTMLElement).closest('a, button')) return;
    const started = startPosterTransition(event);
    // A data-router navigation is a transition by default: React would keep
    // the old page until the lazy title route resolves, leaving the flying
    // poster over the grid. Flushing the navigation paints the skeleton on
    // the click frame, which is the destination the poster is already seeking.
    navigate(href, started ? { flushSync: true } : undefined);
  };

  const openTitleLink = (event: ReactMouseEvent<HTMLAnchorElement>): void => {
    const started = startPosterTransition(event);
    if (!started) return;
    event.preventDefault();
    navigate(href, { flushSync: true });
  };

  const prefetch = (): void => {
    void queryClient.prefetchQuery({
      queryKey: qk.title(item.mediaType, item.id, settings.language, includeAdult),
      queryFn: () =>
        sample
          ? Promise.resolve(sampleDetail(sample))
          : getTitle(
              item.mediaType,
              item.id,
              {
                language: settings.language,
                country: settings.country,
              },
              undefined,
              includeAdult,
            ),
      staleTime: 30 * 60_000,
    });
  };

  const toggle = (): void => {
    void library
      .toggle()
      .then(() => toastSuccess(library.inList ? strings.library.removed : strings.library.added))
      .catch(() => toastError(strings.library.libraryError));
  };

  const wantsImdb = item.anilistScore == null || item.anilistScore <= 0;
  const fetchedRating = useImdbRating(
    item,
    null,
    wantsImdb &&
      (item.imdbRating === undefined || item.imdbRating === null || item.imdbRating <= 0),
  );
  const rating = displayRating(item, fetchedRating);
  const typeLabel =
    animeFormatLabel(item.animeFormat) ??
    (item.mediaType === 'tv' ? strings.title.tvShow : strings.title.movie);

  return (
    <div className="group relative block w-full" onMouseEnter={prefetch} onFocus={prefetch}>
      <div ref={coverRef} className="relative aspect-[2/3] cursor-pointer" onClick={openTitle}>
        <FlipCard
          className="absolute inset-0 touch-auto"
          width="100%"
          height="100%"
          radius="var(--radius-md)"
          background="var(--media-surface-raised)"
          color="var(--media-ink)"
          shadowColor="var(--media-surface-deep)"
          shadowOpacity={0.35}
          reduceMotion={settings.reduceMotion}
          flipped={flipped}
          onFlipChange={setFlipped}
          interactive={false}
          front={
            <CoverFront
              item={item}
              showSampleBadge={showSampleBadge}
              progressPercent={progressPercent}
            />
          }
          back={<CoverBack item={item} rating={rating} typeLabel={typeLabel} />}
        />
        <button
          type="button"
          aria-label={`${strings.actions.flipCard}: ${item.title}`}
          aria-pressed={flipped}
          onClick={() => setFlipped((value) => !value)}
          className={cn(
            'absolute z-raised grid cursor-pointer place-items-center rounded-full border border-media-border-strong bg-media-ink/20 text-media-ink shadow-card backdrop-blur transition-opacity duration-[var(--dur-fast)] hover:bg-media-ink/30 focus-visible:pointer-events-auto focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-media-ink group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100 pointer-coarse:pointer-events-auto pointer-coarse:opacity-100 motion-reduce:transition-none',
            flipped
              ? 'bottom-3 start-3 size-control-md'
              : 'inset-0 m-auto size-12 pointer-events-none opacity-0',
          )}
        >
          <Rotate3d size={18} aria-hidden="true" />
        </button>
        {flipped ? (
          <Link
            to={href}
            onClick={openTitleLink}
            aria-label={`${strings.actions.details}: ${item.title}`}
            className="absolute bottom-3 start-14 end-3 z-raised inline-flex h-control-md items-center justify-center gap-1 rounded-full bg-accent px-3 text-caption font-semibold text-inverse shadow-card transition-colors hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-media-ink focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--media-surface-raised)]"
          >
            {strings.actions.details}
            <ChevronRight size={14} aria-hidden="true" className="rtl:rotate-180" />
          </Link>
        ) : null}
        <div className="absolute end-2 top-2 z-raised flex items-center gap-2">
          {onQuickLook ? (
            <button
              type="button"
              aria-label={`${strings.actions.quickLook}: ${item.title}`}
              onClick={() => onQuickLook(item)}
              className="grid size-9 place-items-center rounded-full bg-media-scrim text-media-ink opacity-0 backdrop-blur transition-opacity duration-[var(--dur-fast)] hover:bg-media-scrim-strong focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-media-ink group-hover:opacity-100 group-focus-within:opacity-100"
            >
              <Info size={16} aria-hidden="true" />
            </button>
          ) : null}
          <button
            type="button"
            aria-label={`${
              library.inList ? strings.actions.removeFromList : strings.actions.addToList
            }: ${item.title}`}
            aria-pressed={library.inList}
            disabled={library.pending}
            onClick={toggle}
            className={cn(
              'grid size-9 place-items-center rounded-full bg-media-scrim text-media-ink backdrop-blur transition-opacity duration-[var(--dur-fast)] hover:bg-media-scrim-strong focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-media-ink disabled:opacity-50 pointer-coarse:size-10',
              library.inList
                ? 'opacity-100'
                : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 pointer-coarse:opacity-100',
            )}
          >
            {library.inList ? (
              <BookmarkCheck size={16} aria-hidden="true" />
            ) : (
              <Bookmark size={16} aria-hidden="true" />
            )}
          </button>
        </div>
      </div>
      <Link
        to={href}
        onClick={openTitleLink}
        className="mt-2.5 block rounded-sm px-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
      >
        <p className="flex items-center gap-1.5 text-caption font-medium text-[var(--text-muted)]">
          {watched ? (
            <span
              aria-label={strings.title.watched}
              title={strings.title.watched}
              className="inline-flex items-center text-[var(--text)]"
            >
              <Check size={11} aria-hidden="true" />
            </span>
          ) : null}
          {rating ? (
            <>
              <Star
                size={11}
                aria-hidden="true"
                fill="currentColor"
                className="text-[var(--star)]"
              />
              <span>{rating.value.toFixed(1)}</span>
              <span className="text-[var(--text-faint)]">{rating.label}</span>
              {rating.votes > 0 ? (
                <span className="text-[var(--text-faint)]">{formatVotes(rating.votes)}</span>
              ) : null}
            </>
          ) : (
            <>
              <span>{item.year ?? typeLabel}</span>
              {item.year ? <span className="text-[var(--text-faint)]">{typeLabel}</span> : null}
            </>
          )}
        </p>
        <p className="mt-1 truncate text-body font-medium leading-5 text-[var(--text)] transition-colors group-hover:text-[var(--text)]">
          {item.title}
        </p>
      </Link>
    </div>
  );
}
