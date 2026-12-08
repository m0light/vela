import { useVirtualizer } from '@tanstack/react-virtual';
import { useLayoutEffect, useRef, useState } from 'react';
import { strings } from '@/lib/strings';
import type { MediaSummary } from '@/lib/types';
import { MediaCard } from './media-card';

/** Matches the `gap-y-8` used by the plain CSS grid. */
const ROW_GAP = 32;
/** Poster is 2:3, plus the two-line caption under it. */
const CAPTION_HEIGHT = 64;
const BREAKPOINTS = [
  { min: 1024, columns: 7 },
  { min: 768, columns: 4 },
  { min: 640, columns: 3 },
  { min: 0, columns: 2 },
] as const;

function columnsForWidth(width: number): number {
  return BREAKPOINTS.find((entry) => width >= entry.min)?.columns ?? 2;
}

function useColumns(): number {
  const [columns, setColumns] = useState(() =>
    typeof window === 'undefined' ? 2 : columnsForWidth(window.innerWidth),
  );

  useLayoutEffect(() => {
    const update = (): void => setColumns(columnsForWidth(window.innerWidth));
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  return columns;
}

/** Rough first-render estimate; rows are measured for real once mounted. */
function estimateRowHeight(columns: number): number {
  if (typeof window === 'undefined') return 480;
  const viewport = window.innerWidth;
  // 2 × --page-gutter: 20px, 24px from sm, 32px from md. Keep in step with tokens.css.
  const pagePadding = viewport >= 768 ? 64 : viewport >= 640 ? 48 : 40;
  const width = Math.max(0, viewport - pagePadding);
  const cardWidth = Math.max(0, (width - (columns - 1) * 16) / columns);
  return Math.round(cardWidth * 1.5 + CAPTION_HEIGHT + ROW_GAP);
}

/**
 * Row-virtualised grid for long paged lists. Rows are measured after mounting
 * so the real poster + caption height is used; a fixed row height would let the
 * next row overlap titles whenever the poster aspect makes a card taller than
 * the estimate.
 */
export function VirtualMediaGrid({
  items,
  showSampleBadge = false,
  progress,
  watched,
  onQuickLook,
}: {
  items: MediaSummary[];
  showSampleBadge?: boolean;
  progress?: Record<string, number>;
  watched?: ReadonlySet<string>;
  onQuickLook?: ((item: MediaSummary) => void) | undefined;
}): React.JSX.Element {
  const columns = useColumns();
  const rowCount = Math.ceil(items.length / columns);
  const listRef = useRef<HTMLDivElement>(null);
  const [scrollMargin, setScrollMargin] = useState(0);
  const scrollElementId = 'main-content';

  useLayoutEffect(() => {
    const list = listRef.current;
    const scrollElement = document.getElementById(scrollElementId);
    if (!list || !scrollElement) return;

    const measure = (): void => {
      // The virtualizer's offsets start at the scroll container's content
      // origin, so tell it how far the grid sits below that origin.
      const next = Math.max(
        0,
        Math.round(
          list.getBoundingClientRect().top -
            scrollElement.getBoundingClientRect().top +
            scrollElement.scrollTop,
        ),
      );
      setScrollMargin((current) => (current === next ? current : next));
    };

    measure();
    const frame = requestAnimationFrame(measure);
    window.addEventListener('resize', measure);
    // Content above the grid (hero, rails, chart hints, errors) can change the
    // grid's offset. Observe the page section so its layout changes are caught.
    const observer = new ResizeObserver(measure);
    const layoutRoot = list.closest('section') ?? list.parentElement;
    if (layoutRoot) observer.observe(layoutRoot);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', measure);
      observer.disconnect();
    };
  }, [columns]);

  const virtualizer = useVirtualizer({
    count: rowCount,
    getScrollElement: () => document.getElementById(scrollElementId),
    // The grid can mount after the page has already been scrolled (the plain
    // grid hands off to this one past 60 items). Starting from 0 would make
    // the virtualizer snap the page back to the top.
    initialOffset: () => document.getElementById(scrollElementId)?.scrollTop ?? 0,
    estimateSize: () => estimateRowHeight(columns),
    overscan: 3,
    scrollMargin,
  });

  return (
    <div
      ref={listRef}
      role="list"
      aria-label={strings.common.titles}
      style={{
        // The list starts at `scrollMargin` inside the scroll container;
        // subtracting it keeps the container's bottom flush with the last row.
        height: `${Math.max(0, virtualizer.getTotalSize() - scrollMargin)}px`,
        position: 'relative',
        width: '100%',
      }}
    >
      {virtualizer.getVirtualItems().map((virtualRow) => {
        const start = virtualRow.index * columns;
        const rowItems = items.slice(start, start + columns);
        return (
          <div
            key={virtualRow.key}
            ref={virtualizer.measureElement}
            data-index={virtualRow.index}
            className="absolute start-0 top-0 grid w-full gap-x-4 pb-8"
            style={{
              transform: `translateY(${virtualRow.start - scrollMargin}px)`,
              gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
            }}
          >
            {rowItems.map((item) => {
              const key = `${item.mediaType}:${item.id}`;
              const percent = progress?.[key];
              return (
                <div key={`${item.mediaType}-${item.id}`} role="listitem">
                  <MediaCard
                    item={item}
                    showSampleBadge={showSampleBadge}
                    {...(percent === undefined ? {} : { progressPercent: percent })}
                    watched={watched?.has(key) ?? false}
                    onQuickLook={onQuickLook}
                  />
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
