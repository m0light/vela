import { Skeleton } from '@/components/ui';
import { strings } from '@/lib/strings';

function LoadingLabel(): React.JSX.Element {
  return <span className="sr-only">{strings.states.loading}</span>;
}

export function LibraryGridSkeleton(): React.JSX.Element {
  return (
    <div role="status" aria-busy="true">
      <LoadingLabel />
      <Skeleton variant="card" count={12} />
    </div>
  );
}

export function LibraryContinueSkeleton(): React.JSX.Element {
  return (
    <div role="status" aria-busy="true" className="space-y-8">
      <LoadingLabel />
      <div className="skeleton-shimmer h-[280px] rounded-md sm:h-[340px]" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 3 }, (_, index) => (
          <div key={index} className="skeleton-shimmer aspect-video rounded-md" />
        ))}
      </div>
    </div>
  );
}

export function LibraryHistorySkeleton(): React.JSX.Element {
  return (
    <div role="status" aria-busy="true" className="space-y-7">
      <LoadingLabel />
      {Array.from({ length: 2 }, (_, group) => (
        <div key={group} className="space-y-2">
          <div className="skeleton-shimmer h-3 w-24 rounded-full" />
          <div className="border-t border-border">
            {Array.from({ length: 3 }, (_, row) => (
              <div
                key={row}
                className="flex items-center gap-3 border-b border-border p-3 last:border-b-0"
              >
                <div className="skeleton-shimmer h-12 w-20 shrink-0 rounded-sm" />
                <div className="flex-1 space-y-2">
                  <div className="skeleton-shimmer h-3.5 w-2/3 rounded-full" />
                  <div className="skeleton-shimmer h-3 w-1/3 rounded-full" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
