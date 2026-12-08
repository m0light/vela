import { forwardRef } from 'react';
import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/utils/cn';

export type SkeletonVariant = 'text' | 'card' | 'hero' | 'rail';

export interface SkeletonProps extends HTMLAttributes<HTMLDivElement> {
  variant?: SkeletonVariant;
  /** Number of text lines (text) or cards (card/rail). */
  count?: number;
}

const BLOCK = 'skeleton-shimmer rounded-md';

function TextLines({ count }: { count: number }): ReactNode {
  const widths = ['w-full', 'w-11/12', 'w-4/5', 'w-2/3', 'w-1/2'];
  return (
    <div className="flex flex-col gap-2">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className={cn(BLOCK, 'h-4', widths[index % widths.length] ?? 'w-full')} />
      ))}
    </div>
  );
}

function Cards({ count }: { count: number }): ReactNode {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(148px,1fr))] gap-x-4 gap-y-7">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className={cn(BLOCK, 'aspect-[2/3] w-full')} />
      ))}
    </div>
  );
}

function RailSkeleton({ count }: { count: number }): ReactNode {
  return (
    <div>
      {/* Mirrors a real rail header so the shelf does not jump 60px on load. */}
      <div className="mb-4 flex h-control-lg items-center">
        <div className="h-7 w-44 rounded-full bg-bg-raised" />
      </div>
      <div className="flex gap-4 overflow-hidden">
        {Array.from({ length: count }, (_, index) => (
          <div
            key={index}
            className={cn(
              BLOCK,
              'aspect-[2/3] w-[var(--layout-poster-sm)] shrink-0 sm:w-[var(--layout-poster-md)]',
            )}
          />
        ))}
      </div>
    </div>
  );
}

export const Skeleton = forwardRef<HTMLDivElement, SkeletonProps>(function Skeleton(
  { variant = 'text', count = 3, className, ...rest },
  ref,
) {
  let content: ReactNode;
  if (variant === 'hero') {
    content = (
      <div
        className={cn(
          BLOCK,
          'h-[clamp(360px,56svh,640px)] w-full [@media(max-height:420px)]:h-[300px]',
        )}
      />
    );
  } else if (variant === 'rail') {
    content = <RailSkeleton count={count} />;
  } else if (variant === 'card') {
    content = <Cards count={count} />;
  } else {
    content = <TextLines count={count} />;
  }

  return (
    <div ref={ref} data-variant={variant} aria-hidden="true" className={className} {...rest}>
      {content}
    </div>
  );
});

Skeleton.displayName = 'Skeleton';
