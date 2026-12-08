import { LoaderCircle } from 'lucide-react';
import { forwardRef } from 'react';
import type { HTMLAttributes } from 'react';
import { strings } from '@/lib/strings';
import { cn } from '@/lib/utils/cn';

export interface SpinnerProps extends Omit<HTMLAttributes<HTMLSpanElement>, 'children'> {
  /** Accessible status text; defaults to the shared "Loading…" copy. */
  label?: string;
  size?: number;
}

export const Spinner = forwardRef<HTMLSpanElement, SpinnerProps>(function Spinner(
  { label = strings.states.loading, size = 20, className, style, ...rest },
  ref,
) {
  return (
    <span ref={ref} role="status" className={cn('inline-flex', className)} style={style} {...rest}>
      <LoaderCircle aria-hidden="true" className="animate-spin text-accent" size={size} />
      <span className="sr-only">{label}</span>
    </span>
  );
});

Spinner.displayName = 'Spinner';
