import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { scrollEdges, type ScrollEdges } from './scroll-edges';

/**
 * Tracks whether a horizontal scroller can still move at either end.
 * Re-measures on scroll, resize and when the caller's content key changes so
 * the fade affordances and paging arrows never lie about the remaining items.
 */
export function useScrollEdges<T extends HTMLElement>(
  contentKey?: unknown,
): {
  ref: RefObject<T | null>;
  edges: ScrollEdges;
} {
  const ref = useRef<T>(null);
  const [edges, setEdges] = useState<ScrollEdges>({ start: true, end: false });

  const measure = useCallback(() => {
    const element = ref.current;
    if (!element) return;
    const next = scrollEdges(element);
    setEdges((current) =>
      current.start === next.start && current.end === next.end ? current : next,
    );
  }, []);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    measure();
    element.addEventListener('scroll', measure, { passive: true });
    window.addEventListener('resize', measure);
    const observer =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => measure());
    observer?.observe(element);
    return () => {
      element.removeEventListener('scroll', measure);
      window.removeEventListener('resize', measure);
      observer?.disconnect();
    };
  }, [measure, contentKey]);

  return { ref, edges };
}
