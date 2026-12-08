import { describe, expect, it } from 'vitest';
import { scrollEdges } from './scroll-edges';

describe('scrollEdges', () => {
  it('reports the start of a scroller that can still move forward', () => {
    expect(scrollEdges({ scrollLeft: 0, clientWidth: 500, scrollWidth: 1000 })).toEqual({
      start: true,
      end: false,
    });
  });

  it('reports neither edge in the middle of a scroller', () => {
    expect(scrollEdges({ scrollLeft: 250, clientWidth: 500, scrollWidth: 1000 })).toEqual({
      start: false,
      end: false,
    });
  });

  it('reports the end of a scroller after paging to the last item', () => {
    expect(scrollEdges({ scrollLeft: 500, clientWidth: 500, scrollWidth: 1000 })).toEqual({
      start: false,
      end: true,
    });
  });

  it('normalises the negative scroll offsets Chrome reports in RTL', () => {
    expect(scrollEdges({ scrollLeft: -250, clientWidth: 500, scrollWidth: 1000 })).toEqual({
      start: false,
      end: false,
    });
    expect(scrollEdges({ scrollLeft: -500, clientWidth: 500, scrollWidth: 1000 })).toEqual({
      start: false,
      end: true,
    });
  });

  it('marks both edges when the content fits without scrolling', () => {
    expect(scrollEdges({ scrollLeft: 0, clientWidth: 1000, scrollWidth: 800 })).toEqual({
      start: true,
      end: true,
    });
  });

  it('applies a small tolerance so sub-pixel offsets still count as an edge', () => {
    expect(scrollEdges({ scrollLeft: 3, clientWidth: 500, scrollWidth: 1000 }).start).toBe(true);
    expect(scrollEdges({ scrollLeft: 497, clientWidth: 500, scrollWidth: 1000 }).end).toBe(true);
  });
});
