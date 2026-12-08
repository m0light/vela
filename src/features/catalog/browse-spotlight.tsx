import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { MediaCard } from '@/components/media/media-card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui';
import { useContinueEntries } from '@/features/library/continue';
import { ContinueCard } from '@/features/library/continue-card';
import { useLibrary, useProgressList, useRemoveFromContinue } from '@/features/library/use-library';
import { isComplete } from '@/lib/playback/progress';
import { strings } from '@/lib/strings';
import type { ProgressRow } from '@/lib/db/types';
import type { MediaType } from '@/lib/types';
import { useSpotlight, type SpotlightKind } from './use-spotlight';

const POSTER_WIDTH = 'w-[148px] shrink-0 snap-start sm:w-[164px]';
const CONTINUE_WIDTH = 'w-[260px] shrink-0 snap-start sm:w-[300px]';

/** Horizontal row with overlay paging, sized for the compact browse shelf. */
function ScrollRow({ label, children }: { label: string; children: ReactNode }): React.JSX.Element {
  const viewport = useRef<HTMLDivElement>(null);
  const page = (direction: -1 | 1): void => {
    const element = viewport.current;
    if (!element) return;
    const sign = getComputedStyle(element).direction === 'rtl' ? -1 : 1;
    element.scrollBy({ left: direction * sign * element.clientWidth * 0.8, behavior: 'smooth' });
  };

  return (
    <div className="relative">
      <div
        ref={viewport}
        role="list"
        aria-label={label}
        className="no-scrollbar flex snap-x snap-mandatory gap-4 overflow-x-auto pb-1"
      >
        {children}
      </div>
      <div className="pointer-events-none absolute inset-y-0 end-0 hidden items-center gap-2 pe-1 sm:flex">
        <button
          type="button"
          aria-label={strings.home.previous}
          onClick={() => page(-1)}
          className="pointer-events-auto grid size-8 place-items-center rounded-full text-faint transition-colors hover:bg-bg-hover hover:text-text"
        >
          <ChevronLeft size={16} aria-hidden="true" className="rtl:rotate-180" />
        </button>
        <button
          type="button"
          aria-label={strings.home.next}
          onClick={() => page(1)}
          className="pointer-events-auto grid size-8 place-items-center rounded-full text-faint transition-colors hover:bg-bg-hover hover:text-text"
        >
          <ChevronRight size={16} aria-hidden="true" className="rtl:rotate-180" />
        </button>
      </div>
    </div>
  );
}

function RowSkeleton(): React.JSX.Element {
  return (
    <div role="status" aria-busy="true" className="flex gap-4 overflow-hidden">
      <span className="sr-only">{strings.states.loading}</span>
      {Array.from({ length: 5 }, (_, index) => (
        <div key={index} className={POSTER_WIDTH}>
          <div className="skeleton-shimmer aspect-[2/3] rounded-md" />
          <div className="skeleton-shimmer mt-2 h-3 w-2/3 rounded-full" />
        </div>
      ))}
    </div>
  );
}

interface BrowseSpotlightProps {
  type: MediaType;
  /** Only live catalogs can serve theatrical or airing shelves. */
  live: boolean;
}

/**
 * One shelf above the grid that gives each page its own identity: resume where
 * you left off, then this week's releases for that medium.
 */
export function BrowseSpotlight({ type, live }: BrowseSpotlightProps): React.JSX.Element | null {
  const progress = useProgressList();
  const library = useLibrary();
  const removeFromContinue = useRemoveFromContinue();
  const rows = progress.rows.filter((row) => row.mediaType === type);
  const continueNow = useContinueEntries(rows, library.rows, 6);
  const kinds: SpotlightKind[] = type === 'movie' ? ['theaters', 'upcoming'] : ['airing'];
  const available = [
    ...(continueNow.entries.length > 0 || continueNow.isLoading
      ? [{ id: 'continue', label: strings.home.continueWatching }]
      : []),
    ...(live
      ? kinds.map((kind) => ({
          id: kind,
          label:
            kind === 'theaters'
              ? strings.browse.inTheaters
              : kind === 'upcoming'
                ? strings.browse.comingSoon
                : strings.browse.newEpisodes,
        }))
      : []),
  ];

  const [picked, setPicked] = useState<string | null>(null);
  const active =
    picked !== null && available.some((tab) => tab.id === picked) ? picked : available[0]?.id;
  const activeKind = kinds.find((kind) => kind === active) ?? null;
  const theaters = useSpotlight(type, 'theaters', activeKind === 'theaters');
  const upcoming = useSpotlight(type, 'upcoming', activeKind === 'upcoming');
  const airing = useSpotlight(type, 'airing', activeKind === 'airing');
  const spotlight =
    activeKind === 'theaters' ? theaters : activeKind === 'upcoming' ? upcoming : airing;

  if (active === undefined) return null;

  const handleRemove = (group: readonly ProgressRow[]): void => {
    const first = group[0];
    if (!first) return;
    const libraryItem = library.rows.find(
      (row) => row.mediaType === first.mediaType && row.tmdbId === first.tmdbId,
    );
    const resumable = group.filter((row) => !isComplete(row.positionSeconds, row.durationSeconds));
    if (resumable.length === 0 && !libraryItem) return;
    void removeFromContinue.remove(resumable, libraryItem).catch(() => undefined);
  };

  return (
    <section aria-label={type === 'movie' ? strings.nav.movies : strings.nav.tv} className="mb-9">
      <Tabs value={active} onValueChange={setPicked}>
        <TabsList className="w-fit">
          {available.map((tab) => (
            <TabsTrigger key={tab.id} value={tab.id}>
              {tab.label}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="continue">
          {continueNow.entries.length > 0 ? (
            <ScrollRow label={strings.home.continueWatching}>
              {continueNow.entries.map((entry) => (
                <div key={entry.key} role="listitem" className={CONTINUE_WIDTH}>
                  <ContinueCard
                    row={entry.row}
                    rows={entry.rows}
                    nextUp={entry.nextUp}
                    onRemove={handleRemove}
                    removing={removeFromContinue.pending}
                  />
                </div>
              ))}
            </ScrollRow>
          ) : continueNow.isLoading ? (
            <RowSkeleton />
          ) : null}
        </TabsContent>

        {kinds.map((kind) => (
          <TabsContent key={kind} value={kind}>
            {activeKind === kind && spotlight.isLoading ? (
              <RowSkeleton />
            ) : activeKind === kind && spotlight.items.length > 0 ? (
              <ScrollRow
                label={
                  kind === 'theaters'
                    ? strings.browse.inTheaters
                    : kind === 'upcoming'
                      ? strings.browse.comingSoon
                      : strings.browse.newEpisodes
                }
              >
                {spotlight.items.map((item) => (
                  <div
                    key={`${item.mediaType}-${item.id}`}
                    role="listitem"
                    className={POSTER_WIDTH}
                  >
                    <MediaCard item={item} showSampleBadge={item.isSample === true} />
                  </div>
                ))}
              </ScrollRow>
            ) : (
              <p className="text-small text-[var(--text-muted)]">{strings.browse.spotlightEmpty}</p>
            )}
          </TabsContent>
        ))}
      </Tabs>
    </section>
  );
}
