import { Button } from '@/components/ui';
import { useInfiniteScroll } from '@/lib/hooks/use-infinite-scroll';
import { strings } from '@/lib/strings';
import type { MediaSummary } from '@/lib/types';
import { MediaGrid } from './media-grid';

interface InfiniteMediaGridProps {
  items: MediaSummary[];
  hasMore: boolean;
  isFetchingMore: boolean;
  onLoadMore: () => void;
  showSampleBadge?: boolean;
  /** Progress percentage keyed by `mediaType:id`. */
  progress?: Record<string, number>;
  /** Titles with no progress left, keyed by `mediaType:id`. */
  watched?: ReadonlySet<string>;
  onQuickLook?: ((item: MediaSummary) => void) | undefined;
  /** Message shown when fetching the next page failed. */
  loadMoreError?: string | null;
  onRetry?: () => void;
  /** Total known results, when the API reports it. */
  resultCount?: number;
}

/** Grid that pages in more results as its sentinel nears the viewport. */
export function InfiniteMediaGrid({
  items,
  hasMore,
  isFetchingMore,
  onLoadMore,
  showSampleBadge = false,
  progress,
  watched,
  onQuickLook,
  loadMoreError,
  onRetry,
  resultCount,
}: InfiniteMediaGridProps): React.JSX.Element {
  const sentinelRef = useInfiniteScroll(onLoadMore, hasMore && !isFetchingMore && !loadMoreError);

  return (
    <div>
      {typeof resultCount === 'number' ? (
        <p role="status" className="mb-4 text-small text-[var(--text-muted)]">
          {resultCount} {strings.search.resultsCount}
        </p>
      ) : null}
      <MediaGrid
        items={items}
        showSampleBadge={showSampleBadge}
        {...(progress === undefined ? {} : { progress })}
        {...(watched === undefined ? {} : { watched })}
        {...(onQuickLook === undefined ? {} : { onQuickLook })}
      />
      <div ref={sentinelRef} aria-hidden="true" className="h-px" />
      {loadMoreError ? (
        <div role="alert" className="mt-6 flex flex-col items-center gap-2">
          <p className="text-small text-[var(--danger)]">
            {loadMoreError || strings.search.loadMoreFailed}
          </p>
          {onRetry ? (
            <Button variant="secondary" onClick={onRetry}>
              {strings.actions.retry}
            </Button>
          ) : null}
        </div>
      ) : hasMore ? (
        <div className="mt-6 flex justify-center">
          <Button variant="secondary" onClick={onLoadMore} loading={isFetchingMore}>
            {strings.actions.loadMore}
          </Button>
        </div>
      ) : items.length > 0 ? (
        <p role="status" className="mt-6 text-center text-small text-[var(--text-muted)]">
          {strings.states.endOfResults}
        </p>
      ) : null}
    </div>
  );
}
