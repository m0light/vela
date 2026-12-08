import { useLocation } from 'react-router-dom';
import { usePosterTransitionTarget } from '@/components/media/poster-transition';
import { Skeleton } from '@/components/ui/skeleton';
import { posterKey } from '@/lib/transitions/poster-transition';
import type { MediaType } from '@/lib/types';

/**
 * Shared loading shell for the title route. It mirrors the real hero geometry,
 * including the poster column, so the flying cover has a real destination from
 * the first frame. The poster placeholder is covered by the clone during a
 * transition and shimmers when the page is opened directly.
 */
export function TitleSkeleton({
  mediaType,
  id,
}: {
  mediaType: MediaType;
  id: number;
}): React.JSX.Element {
  const poster = usePosterTransitionTarget(posterKey(mediaType, id), 'skeleton');

  return (
    <div className="mx-auto w-full max-w-content" aria-busy="true">
      <header
        ref={poster.stageRef}
        className="-mt-topbar bleed-page relative isolate overflow-hidden bg-media-deep text-media-ink"
      >
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-br from-media-art via-media-art-deep to-media-deep"
        />
        <div aria-hidden="true" className="absolute inset-0 media-scrim-bottom" />
        <div className="relative flex min-h-[clamp(500px,64vh,720px)] flex-col justify-end px-5 pb-10 pt-24 sm:px-6 sm:pb-12 md:px-8">
          <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-end sm:gap-6 lg:gap-9">
            <div
              ref={poster.posterRef}
              className="block w-[var(--layout-poster-sm)] shrink-0 overflow-hidden rounded-md border border-media-border bg-media-surface-raised shadow-[var(--media-shadow)] sm:w-[var(--layout-poster-lg)] lg:w-[var(--layout-poster-xl)]"
            >
              <div className="aspect-[2/3] skeleton-shimmer" />
            </div>
            <div className="min-w-0 max-w-reading-wide flex-1 space-y-4">
              <div className="skeleton-shimmer h-4 w-20 rounded-full" />
              <div className="skeleton-shimmer h-12 w-3/4 rounded-md" />
              <div className="skeleton-shimmer h-3.5 w-1/2 rounded-full" />
              <div className="skeleton-shimmer h-3.5 w-2/3 rounded-full" />
              <div className="flex flex-wrap gap-2.5 pt-2">
                <div className="skeleton-shimmer h-12 w-32 rounded-full" />
                <div className="skeleton-shimmer h-12 w-36 rounded-full" />
                <div className="skeleton-shimmer h-12 w-40 rounded-full" />
              </div>
            </div>
          </div>
        </div>
      </header>
      <div className="mt-9 grid gap-10 xl:grid-cols-[minmax(0,1fr)_360px] xl:gap-12">
        <div className="min-w-0 space-y-12">
          <Skeleton variant="text" count={5} />
          <Skeleton variant="rail" count={6} />
        </div>
        <div className="space-y-7">
          <Skeleton variant="text" count={5} />
          <Skeleton variant="text" count={5} />
        </div>
      </div>
    </div>
  );
}

/**
 * The title route's Suspense fallback. It renders the same skeleton as the
 * data-loading state, so the title shell and its poster slot exist on the
 * click frame instead of waiting for the route chunk.
 */
export function TitleRouteFallback(): React.JSX.Element {
  const location = useLocation();
  const match = /^\/title\/(movie|tv)\/(-?\d+)$/.exec(location.pathname);

  if (!match) {
    return (
      <div className="mx-auto w-full max-w-content space-y-9" aria-busy="true">
        <div className="skeleton-shimmer h-[clamp(360px,56svh,640px)] w-full rounded-md" />
        <Skeleton variant="rail" count={6} />
      </div>
    );
  }

  const mediaType: MediaType = match[1] === 'tv' ? 'tv' : 'movie';
  return <TitleSkeleton mediaType={mediaType} id={Number(match[2] ?? '')} />;
}
