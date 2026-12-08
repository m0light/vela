import { forwardRef } from 'react';
import type { HTMLAttributes } from 'react';
import { strings } from '@/lib/strings';
import { cn } from '@/lib/utils/cn';

export interface ProgressBarProps extends HTMLAttributes<HTMLDivElement> {
  /** Percentage in the range 0–100; out-of-range values are clamped. */
  value: number;
  variant?: 'thin' | 'seek';
  /** `media` keeps the bar legible on the fixed-dark artwork layer. */
  tone?: 'accent' | 'media';
  label?: string;
}

export function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

export const ProgressBar = forwardRef<HTMLDivElement, ProgressBarProps>(function ProgressBar(
  {
    value,
    variant = 'thin',
    tone = 'accent',
    label = strings.settings.sections.playback,
    className,
    style,
    ...rest
  },
  ref,
) {
  const percent = clampPercent(value);

  return (
    <div
      ref={ref}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      data-variant={variant}
      className={cn(
        'w-full overflow-hidden rounded-full',
        tone === 'media' ? 'bg-media-ink/30' : 'bg-bg-hover',
        variant === 'thin' ? 'h-1' : 'h-2',
        className,
      )}
      style={style}
      {...rest}
    >
      <div
        className={cn(
          'h-full rounded-full transition-[width] duration-[var(--dur-fast)]',
          tone === 'media' ? 'bg-media-ink' : 'bg-accent',
        )}
        style={{ width: `${percent}%` }}
      />
    </div>
  );
});

ProgressBar.displayName = 'ProgressBar';
