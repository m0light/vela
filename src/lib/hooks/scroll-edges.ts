export interface ScrollEdges {
  start: boolean;
  end: boolean;
}

const EDGE_TOLERANCE = 4;

/** Which ends of a horizontal scroller still have content beyond the fold. */
export function scrollEdges(
  metrics: Pick<HTMLElement, 'scrollLeft' | 'clientWidth' | 'scrollWidth'>,
): ScrollEdges {
  // RTL scrollLeft runs from 0 at the start edge to negative values.
  const offset = Math.abs(metrics.scrollLeft);
  return {
    start: offset <= EDGE_TOLERANCE,
    end: offset + metrics.clientWidth >= metrics.scrollWidth - EDGE_TOLERANCE,
  };
}
