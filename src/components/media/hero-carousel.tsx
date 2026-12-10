import { Bookmark, BookmarkCheck, Pause, Play, Star } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Artwork } from '@/components/media/artwork';
import { displayRating, formatVotes } from '@/components/media/rating';
import { Button, toastError, toastSuccess } from '@/components/ui';
import { playTargetPath } from '@/features/library/continue';
import { useLibraryToggle, useProgressList } from '@/features/library/use-library';
import { TrailerButton } from '@/features/title/trailer-dialog';
import { useTitleDetail } from '@/features/title/use-title';
import { useImdbRating } from '@/lib/api/imdb/hooks';
import { selectTrailer } from '@/lib/api/tmdb/mappers';
import { useSettings } from '@/lib/settings/use-settings';
import { strings } from '@/lib/strings';
import type { MediaSummary } from '@/lib/types';
import { cn } from '@/lib/utils/cn';

interface HeroCarouselProps {
  items: MediaSummary[];
  /** Browse pages keep their own h1, so the carousel title becomes an h2. */
  headingLevel?: 'h1' | 'h2';
  /** Layout classes from the page; the carousel fills the box it is given. */
  className?: string | undefined;
  /** Split layouts put the slide controls at the hero's top-left. */
  controls?: 'bottom' | 'top';
}

const SLIDE_MS = 7000;
export const HERO_SLIDE_LIMIT = 5;

export const HERO_HEIGHT =
  'min-h-[clamp(432px,calc(120svh_-_432px),984px)] [@media(max-height:420px)]:min-h-[360px]';

const glassButton = 'border-0 bg-media-ink/10 text-media-ink hover:bg-media-ink/20';
const heroFocus =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-media-ink focus-visible:ring-offset-2 focus-visible:ring-offset-media-deep';

/**
 * Play, save and trailer actions for the current slide. The detail query is
 * shared with cards and the title page, and the Play target follows saved
 * progress so a returning viewer resumes instead of starting over.
 */
function HeroActions({ item }: { item: MediaSummary }): React.JSX.Element {
  const detail = useTitleDetail(item.mediaType, item.id, true);
  const progress = useProgressList();
  const library = useLibraryToggle(item);
  const href = playTargetPath(item, detail.data ?? undefined, progress.rows);
  const trailer = detail.data ? selectTrailer(detail.data.videos) : null;

  const toggleLibrary = (): void => {
    void library
      .toggle()
      .then(() => toastSuccess(library.inList ? strings.library.removed : strings.library.added))
      .catch(() => toastError(strings.library.libraryError));
  };

  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <Button
        asChild
        className={cn(
          'h-11 bg-media-ink px-6 text-body text-media-surface hover:bg-media-ink/90',
          heroFocus,
        )}
      >
        <Link
          to={href}
          aria-label={`${item.isSample ? strings.actions.details : strings.actions.play} ${item.title}`}
        >
          <Play size={16} aria-hidden="true" fill="currentColor" />
          {item.isSample ? strings.actions.details : strings.actions.play}
        </Link>
      </Button>
      <Button
        variant="secondary"
        aria-pressed={library.inList}
        aria-label={
          library.inList
            ? `${strings.actions.removeFromList}: ${item.title}`
            : `${strings.actions.addToList}: ${item.title}`
        }
        loading={library.pending}
        onClick={toggleLibrary}
        className={cn('h-11 px-4', glassButton, heroFocus)}
      >
        {library.inList ? (
          <BookmarkCheck size={17} aria-hidden="true" />
        ) : (
          <Bookmark size={17} aria-hidden="true" />
        )}
        <span className="hidden sm:inline">
          {library.inList ? strings.title.bookmarked : strings.title.notBookmarked}
        </span>
      </Button>
      <TrailerButton
        trailer={trailer}
        title={item.title}
        className={cn('h-11 px-4', glassButton, heroFocus)}
      />
    </div>
  );
}

export function HeroCarousel({
  items,
  headingLevel = 'h1',
  className,
  controls = 'bottom',
}: HeroCarouselProps): React.JSX.Element {
  const { settings } = useSettings();
  const slides = items.slice(0, HERO_SLIDE_LIMIT);
  const Heading = headingLevel;
  const [index, setIndex] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [manualPaused, setManualPaused] = useState(false);

  useEffect(() => {
    if (index > slides.length - 1) setIndex(0);
  }, [slides.length, index]);

  useEffect(() => {
    if (manualPaused || hovered || settings.reduceMotion || slides.length < 2) return;
    const timer = setInterval(() => {
      setIndex((current) => (current + 1) % slides.length);
    }, SLIDE_MS);
    return () => clearInterval(timer);
  }, [manualPaused, hovered, settings.reduceMotion, slides.length]);

  const active = slides.length > 0 ? (slides[Math.min(index, slides.length - 1)] ?? null) : null;
  const fetchedRating = useImdbRating(active, null, !active?.imdbRating);

  if (slides.length === 0) {
    return (
      <section
        aria-label={strings.home.featured}
        className={cn(
          'relative isolate flex flex-col justify-end overflow-hidden bg-media-deep px-5 pb-12 text-media-ink sm:px-6 md:px-8',
          className,
        )}
      >
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-br from-media-art via-media-art-deep to-media-deep"
        />
        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-media-deep to-transparent"
        />
        <Heading className="relative max-w-[18ch] text-hero font-semibold text-media-ink">
          {strings.app.tagline}
        </Heading>
        <p className="relative mt-4 max-w-[56ch] text-body leading-6 text-media-ink-muted">
          {strings.app.description}
        </p>
        <Link
          to="/movies"
          className="relative mt-6 inline-flex h-11 w-fit items-center rounded-full bg-accent px-6 text-body font-semibold text-inverse"
        >
          {strings.library.browse}
        </Link>
      </section>
    );
  }

  if (!active) return <></>;
  const rating = displayRating(active, fetchedRating);
  const slideControls = (
    <div className="flex items-center gap-3">
      <div className="flex items-center gap-2">
        {slides.map((item, slideIndex) => (
          <button
            key={`${item.mediaType}-${item.id}-dot`}
            type="button"
            onClick={() => setIndex(slideIndex)}
            aria-label={item.title}
            aria-current={slideIndex === index}
            className="group/dot grid h-11 w-8 place-items-center sm:h-8 sm:w-7"
          >
            <span
              className={cn(
                'block h-1 rounded-full transition-all duration-slow',
                slideIndex === index
                  ? 'w-7 bg-media-ink'
                  : 'w-3 bg-media-ink/40 group-hover/dot:bg-media-ink/70',
              )}
            />
          </button>
        ))}
      </div>
      {slides.length > 1 ? (
        <button
          type="button"
          onClick={() => setManualPaused((value) => !value)}
          aria-label={manualPaused ? strings.home.playSlideshow : strings.home.pauseSlideshow}
          aria-pressed={manualPaused}
          className="grid size-11 place-items-center rounded-full text-media-ink-muted transition-colors hover:bg-media-scrim hover:text-media-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-media-ink sm:size-8"
        >
          {manualPaused ? (
            <Play size={14} aria-hidden="true" fill="currentColor" />
          ) : (
            <Pause size={14} aria-hidden="true" fill="currentColor" />
          )}
        </button>
      ) : null}
    </div>
  );

  return (
    <section
      aria-label={strings.home.featured}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setHovered(true)}
      onBlurCapture={() => setHovered(false)}
      className={cn(
        'group relative isolate flex flex-col justify-end overflow-hidden bg-media-deep',
        className,
      )}
    >
      {slides.map((item, slideIndex) => (
        <div
          key={`${item.mediaType}-${item.id}`}
          aria-hidden={slideIndex !== index}
          inert={slideIndex !== index}
          className={cn(
            'absolute inset-0 transition-opacity duration-slower ease-out',
            slideIndex === index ? 'opacity-100' : 'opacity-0',
          )}
        >
          <Artwork
            path={item.backdropPath}
            alt=""
            size="w1280"
            srcSizes={['w780', 'w1280']}
            sizes="(max-width: 1023px) 100vw, (max-width: 1600px) 66vw, 1100px"
            priority={slideIndex === 0}
            fallback={
              <div className="h-full w-full bg-gradient-to-br from-media-art via-media-art-deep to-media-deep " />
            }
          />
        </div>
      ))}

      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-r from-media-scrim-strong via-media-scrim-soft to-transparent rtl:bg-gradient-to-l"
      />
      <div
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 h-2/6 bg-gradient-to-t from-media-deep via-media-deep/60 to-transparent "
      />

      {controls === 'top' ? (
        <div className="absolute start-5 top-[calc(var(--layout-topbar)+var(--space-3))] z-10 sm:start-6 md:start-8">
          {slideControls}
        </div>
      ) : null}

      <div className="relative flex flex-col gap-5 px-5 pb-10 sm:px-6 md:px-8">
        <div className="max-w-[72%] sm:max-w-[60ch]">
          <p className="text-caption font-medium text-media-ink-muted">
            {active.year ?? strings.home.featured}
          </p>
          <Heading className="mt-2 text-shadow-hero text-hero font-semibold text-media-ink">
            <Link
              to={`/title/${active.mediaType}/${active.id}`}
              className="rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-media-ink"
            >
              {active.title}
            </Link>
          </Heading>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-caption font-medium text-media-ink-muted">
            {rating ? (
              <span className="inline-flex items-center gap-1.5">
                <Star size={13} aria-hidden="true" fill="currentColor" className="text-star" />
                {rating.value.toFixed(1)}{' '}
                <span className="text-media-ink-faint">{rating.label}</span>
              </span>
            ) : null}
            {rating && rating.votes > 0 ? (
              <span>
                {formatVotes(rating.votes)} {strings.home.votes}
              </span>
            ) : (
              <span>{active.mediaType === 'tv' ? strings.title.tvShow : strings.title.movie}</span>
            )}
            {active.imdbRank ? <span>#{active.imdbRank}</span> : null}
            <span className="text-media-ink-faint">
              {active.isSample ? strings.home.sample : strings.home.trending}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <HeroActions item={active} />
          {controls === 'bottom' ? slideControls : null}
        </div>
      </div>
    </section>
  );
}
