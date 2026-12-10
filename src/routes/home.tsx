import { useEffect, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { MediaCard } from '@/components/media/media-card';
import { GenrePills } from '@/components/media/genre-pills';
import { HeroCarousel, HERO_HEIGHT, HERO_SLIDE_LIMIT } from '@/components/media/hero-carousel';
import { Rail } from '@/components/media/rail';
import { Button, Skeleton, toastError, toastSuccess } from '@/components/ui';
import { useAnimeRail } from '@/features/anime/use-anime';
import { dedupeRails, mediaKey } from '@/features/catalog/home-rails';
import { useHomeCatalog } from '@/features/catalog/use-home-catalog';
import { ContinueCard, ContinueRow } from '@/features/library/continue-card';
import { useContinueEntries } from '@/features/library/continue';
import { usePersonalRail } from '@/features/library/recommendations';
import {
  useHistory,
  useLibrary,
  libraryToSummary,
  useProgressList,
  useRatings,
  useRemoveFromContinue,
} from '@/features/library/use-library';
import { useTitleDetail } from '@/features/title/use-title';
import { useMediaQuery } from '@/lib/hooks/use-media-query';
import { isComplete } from '@/lib/playback/progress';
import { useSettings } from '@/lib/settings/use-settings';
import { strings } from '@/lib/strings';
import { cn } from '@/lib/utils/cn';
import type { ContinueEntry } from '@/features/library/continue';
import type { HistoryRow, ProgressRow } from '@/lib/db/types';

const CARD_WIDTH = 'w-[var(--layout-poster-sm)] shrink-0 snap-start sm:w-[var(--layout-poster-md)]';
/**
 * Four across from `lg`, six from `xl`, seven from `2xl`. The percentages
 * resolve inside the rail scroller, so the row fills the page width and the
 * extra entries page horizontally at the same card size.
 */
const CONTINUE_CARD_WIDTH =
  'w-[260px] shrink-0 snap-start sm:w-[300px] lg:w-[calc((100%_-_48px)_/_4)] xl:w-[calc((100%_-_80px)_/_6)] 2xl:w-[calc((100%_-_96px)_/_7)]';

function ContinueRailSkeleton(): React.JSX.Element {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={strings.home.continueWatching}
      className="mb-11"
    >
      <span className="sr-only">{strings.states.loading}</span>
      <div className="mb-4 flex h-control-lg items-center">
        <div className="h-7 w-44 rounded-full bg-bg-raised" />
      </div>
      <div className="flex gap-4 overflow-hidden">
        {Array.from({ length: 7 }, (_, index) => (
          <div key={index} className={CONTINUE_CARD_WIDTH}>
            <div className="skeleton-shimmer aspect-video rounded-md" />
          </div>
        ))}
      </div>
    </div>
  );
}

function ContinueRail({
  entries,
  isLoading,
  onRemove,
  removing,
}: {
  entries: ContinueEntry[];
  isLoading: boolean;
  onRemove: (rows: readonly ProgressRow[]) => void;
  removing: boolean;
}): React.JSX.Element | null {
  if (entries.length === 0) return isLoading ? <ContinueRailSkeleton /> : null;

  return (
    <div>
      <Rail title={strings.home.continueWatching} seeAllTo="/library?tab=continue">
        {entries.map((entry) => (
          <div key={entry.key} role="listitem" className={CONTINUE_CARD_WIDTH}>
            <ContinueCard
              row={entry.row}
              rows={entry.rows}
              nextUp={entry.nextUp}
              onRemove={onRemove}
              removing={removing}
            />
          </div>
        ))}
      </Rail>
    </div>
  );
}

function ContinueRowSkeleton(): React.JSX.Element {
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

function HomeContinuePanel({
  entries,
  isLoading,
  onRemove,
  removing,
}: {
  entries: ContinueEntry[];
  isLoading: boolean;
  onRemove: (rows: readonly ProgressRow[]) => void;
  removing: boolean;
}): React.JSX.Element {
  return (
    <section
      data-home-continue="panel"
      aria-labelledby="home-continue-heading"
      aria-busy={isLoading ? 'true' : undefined}
      className="flex min-h-0 flex-col"
    >
      <header className="mb-4 flex items-start justify-between gap-3">
        <h2 id="home-continue-heading" className="min-w-0 text-h3 font-semibold text-text">
          {strings.home.continueWatching}
        </h2>
        <Link
          to="/library?tab=continue"
          className="-mx-2 inline-flex h-11 shrink-0 items-center rounded-full px-2 text-caption font-medium text-muted transition-colors hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
        >
          {strings.home.seeAll}
        </Link>
      </header>
      <div className="flex flex-col gap-2" role={isLoading ? 'status' : undefined}>
        {isLoading ? (
          <>
            <span className="sr-only">{strings.states.loading}</span>
            {Array.from({ length: 4 }, (_, index) => (
              <div key={index} className={cn(index === 3 && 'hidden 2xl:block')}>
                <ContinueRowSkeleton />
              </div>
            ))}
          </>
        ) : (
          entries.slice(0, 4).map((entry, index) => (
            <div key={entry.key} className={cn(index === 3 && 'hidden 2xl:block')}>
              <ContinueRow
                row={entry.row}
                rows={entry.rows}
                nextUp={entry.nextUp}
                onRemove={onRemove}
                removing={removing}
              />
            </div>
          ))
        )}
      </div>
    </section>
  );
}

function HistoryRailItem({ row }: { row: HistoryRow }): React.JSX.Element | null {
  const detail = useTitleDetail(row.mediaType, row.tmdbId, true);
  if (!detail.data) return null;
  return (
    <div role="listitem" className={CARD_WIDTH}>
      <MediaCard item={detail.data} />
    </div>
  );
}

export default function HomePage(): React.JSX.Element {
  const navigate = useNavigate();
  const isLarge = useMediaQuery('(min-width: 1024px)');
  const { settings, isLoading } = useSettings();
  const { rails, limited, mode, isLoading: catalogLoading, retry } = useHomeCatalog();
  const animeRail = useAnimeRail();
  const progress = useProgressList();
  const library = useLibrary();
  const history = useHistory(12);
  const ratings = useRatings();
  const removeFromContinue = useRemoveFromContinue();
  const continueNow = useContinueEntries(progress.rows, library.rows, 8);
  const continueLoading =
    progress.isLoading || library.isLoading || continueNow.isLoading || continueNow.isDetailLoading;
  const split = isLarge && (continueNow.entries.length > 0 || continueLoading);

  const featured = useMemo(() => rails[0]?.items.slice(0, HERO_SLIDE_LIMIT) ?? [], [rails]);

  const recentHistory = useMemo(() => {
    const seen = new Set<string>();
    return history.rows.filter((row) => {
      const key = mediaKey({ mediaType: row.mediaType, id: row.tmdbId });
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [history.rows]);

  const continueKeys = useMemo(
    () =>
      new Set(
        continueNow.entries.map((entry) =>
          mediaKey({ mediaType: entry.row.mediaType, id: entry.row.tmdbId }),
        ),
      ),
    [continueNow.entries],
  );
  const heroKeys = useMemo(() => new Set(featured.map(mediaKey)), [featured]);
  const libraryKeys = useMemo(
    () =>
      new Set(library.rows.map((row) => mediaKey({ mediaType: row.mediaType, id: row.tmdbId }))),
    [library.rows],
  );
  const savedForLater = useMemo(
    () => library.rows.filter((row) => row.status === 'planned'),
    [library.rows],
  );
  const historyKeys = useMemo(
    () =>
      new Set(recentHistory.map((row) => mediaKey({ mediaType: row.mediaType, id: row.tmdbId }))),
    [recentHistory],
  );

  const personalExcluded = useMemo(
    () => new Set([...continueKeys, ...heroKeys, ...libraryKeys, ...historyKeys]),
    [continueKeys, heroKeys, libraryKeys, historyKeys],
  );
  const personal = usePersonalRail({
    ratings: ratings.rows,
    library: library.rows,
    history: history.rows,
    excluded: personalExcluded,
  });
  const personalKeys = useMemo(() => new Set(personal.items.map(mediaKey)), [personal.items]);

  const genericRails = useMemo(() => {
    const withAnime =
      animeRail.length > 0
        ? [
            ...rails,
            {
              title: strings.home.popularAnime,
              items: animeRail,
              seeAllTo: '/anime',
              isSample: false,
            },
          ]
        : rails;
    return dedupeRails(
      withAnime,
      new Set([...heroKeys, ...continueKeys, ...personalKeys, ...libraryKeys]),
    );
  }, [rails, animeRail, heroKeys, continueKeys, personalKeys, libraryKeys]);

  useEffect(() => {
    if (!isLoading && !settings.onboardingComplete) navigate('/onboarding', { replace: true });
  }, [isLoading, settings.onboardingComplete, navigate]);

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

  const catalogLoadingEmpty = catalogLoading && rails.every((rail) => rail.items.length === 0);

  return (
    <section aria-label={strings.nav.home} className="-mt-topbar mx-auto w-full max-w-content">
      <h1 className="sr-only">{strings.nav.home}</h1>

      <div
        className={cn(
          split && 'lg:mt-topbar lg:grid lg:grid-cols-[minmax(0,2fr)_minmax(320px,1fr)] lg:gap-4',
        )}
      >
        {catalogLoadingEmpty ? (
          <div role="status" aria-busy="true" className={cn(!split && 'bleed-page')}>
            <span className="sr-only">{strings.states.loading}</span>
            <div
              aria-hidden="true"
              className={cn(
                'skeleton-shimmer w-full',
                split ? 'min-h-[380px] rounded-lg lg:min-h-[clamp(380px,32vw,640px)]' : HERO_HEIGHT,
              )}
            />
          </div>
        ) : (
          <HeroCarousel
            items={featured}
            headingLevel="h2"
            className={
              split
                ? 'min-h-[380px] rounded-lg pt-topbar lg:min-h-[clamp(380px,32vw,640px)]'
                : cn('bleed-page', HERO_HEIGHT)
            }
            controls={split ? 'top' : 'bottom'}
          />
        )}

        {split ? (
          <HomeContinuePanel
            entries={continueNow.entries}
            isLoading={continueLoading}
            onRemove={handleRemoveProgress}
            removing={removeFromContinue.pending}
          />
        ) : null}
      </div>

      {/* The hero is the only full-bleed band; every shelf below it keeps a
          content inset so headings and first cards agree with the hero copy. */}
      <div className="pt-8">
        {limited ? (
          <div
            role="status"
            className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 border-y border-border py-3"
          >
            <span className="text-caption font-semibold text-text">
              {strings.home.limitedTitle}
            </span>
            <p className="flex-1 text-small text-muted">{strings.home.limitedBody}</p>
            <Link
              to="/settings?tab=connections"
              className="text-small font-medium text-text underline-offset-4 hover:underline"
            >
              {strings.home.addKey} →
            </Link>
          </div>
        ) : mode === 'error' ? (
          <div
            role="alert"
            className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 border-y border-warning/25 bg-warning/5 py-3"
          >
            <span className="text-caption font-semibold text-warning">
              {strings.home.failedTitle}
            </span>
            <p className="flex-1 text-small text-muted">{strings.home.failedBody}</p>
            <Button size="sm" variant="secondary" onClick={retry}>
              {strings.actions.retry}
            </Button>
          </div>
        ) : null}

        {!isLarge ? (
          <ContinueRail
            entries={continueNow.entries}
            isLoading={continueLoading}
            onRemove={handleRemoveProgress}
            removing={removeFromContinue.pending}
          />
        ) : null}

        {personal.title ? (
          <Rail title={personal.title}>
            {personal.items.map((item) => (
              <div key={`${item.mediaType}-${item.id}`} role="listitem" className={CARD_WIDTH}>
                <MediaCard item={item} />
              </div>
            ))}
          </Rail>
        ) : null}

        {savedForLater.length > 0 ? (
          <Rail title={strings.home.myList} seeAllTo="/library">
            {savedForLater.slice(0, 12).map((row) => (
              <div key={`${row.mediaType}-${row.tmdbId}`} role="listitem" className={CARD_WIDTH}>
                <MediaCard item={libraryToSummary(row)} />
              </div>
            ))}
          </Rail>
        ) : null}

        <GenrePills />

        {catalogLoadingEmpty ? (
          <div role="status" aria-busy="true" className="space-y-11">
            <span className="sr-only">{strings.states.loading}</span>
            <Skeleton variant="rail" count={7} />
            <Skeleton variant="rail" count={7} />
          </div>
        ) : (
          genericRails.map((rail) => (
            <Rail key={rail.title} title={rail.title} seeAllTo={rail.seeAllTo}>
              {rail.items.map((item) => (
                <div key={`${item.mediaType}-${item.id}`} role="listitem" className={CARD_WIDTH}>
                  <MediaCard item={item} showSampleBadge={rail.isSample} />
                </div>
              ))}
            </Rail>
          ))
        )}

        {recentHistory.length > 0 ? (
          <Rail title={strings.home.recentlyViewed} seeAllTo="/library?tab=history">
            {recentHistory.slice(0, 12).map((row) => (
              <HistoryRailItem key={`${row.mediaType}-${row.tmdbId}`} row={row} />
            ))}
          </Rail>
        ) : null}
      </div>
    </section>
  );
}
