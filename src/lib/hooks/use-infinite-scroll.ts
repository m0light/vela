import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';

/**
 * Returns a sentinel ref; `onLoadMore` fires when it nears the viewport.
 * Pass `enabled = false` while a page is already loading or the list is exhausted.
 */
export function useInfiniteScroll(
  onLoadMore: () => void,
  enabled: boolean,
): RefObject<HTMLDivElement | null> {
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const callbackRef = useRef(onLoadMore);
  callbackRef.current = onLoadMore;

  useEffect(() => {
    const node = sentinelRef.current;
    if (!enabled || !node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) callbackRef.current();
      },
      { rootMargin: '600px 0px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [enabled]);

  return sentinelRef;
}
