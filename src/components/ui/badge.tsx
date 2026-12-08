import { forwardRef } from 'react';
import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/utils/cn';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: 'neutral' | 'gold' | 'success' | 'warning' | 'danger';
}

const variantClasses: Record<NonNullable<BadgeProps['variant']>, string> = {
  neutral: 'border-border bg-bg-raised text-muted',
  gold: 'border-transparent bg-accent-soft text-accent',
  success: 'border-transparent bg-success/15 text-success',
  warning: 'border-transparent bg-warning/15 text-warning',
  danger: 'border-transparent bg-danger/15 text-danger',
};

export const Badge = forwardRef<HTMLSpanElement, BadgeProps>(function Badge(
  { variant = 'neutral', className, children, ...rest },
  ref,
) {
  return (
    <span
      ref={ref}
      className={cn(
        'micro inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-semibold',
        variantClasses[variant],
        className,
      )}
      {...rest}
    >
      {children}
    </span>
  );
});

Badge.displayName = 'Badge';
