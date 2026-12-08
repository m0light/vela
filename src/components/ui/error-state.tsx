import { CircleAlert } from 'lucide-react';
import { forwardRef, useEffect, useState } from 'react';
import type { HTMLAttributes, ReactNode } from 'react';
import { strings } from '@/lib/strings';
import { cn } from '@/lib/utils/cn';
import { Button } from './button';

export interface ErrorStateProps extends HTMLAttributes<HTMLDivElement> {
  /** Retry is always offered — an error state must never be a dead end. */
  onRetry: () => void;
  title?: string;
  description?: string;
  retryLabel?: string;
  /** Seconds from an AppError.retryAfter; disables retry until it reaches zero. */
  retryAfterSeconds?: number | undefined;
  /** Optional second action, e.g. "Open Settings → Connected services". */
  secondaryLabel?: string | undefined;
  onSecondary?: (() => void) | undefined;
  icon?: ReactNode;
  size?: 'page' | 'section' | 'inline';
}

export const ErrorState = forwardRef<HTMLDivElement, ErrorStateProps>(function ErrorState(
  {
    onRetry,
    title = strings.states.errorTitle,
    description = strings.states.errorBody,
    retryLabel = strings.actions.retry,
    retryAfterSeconds,
    secondaryLabel,
    onSecondary,
    icon,
    size = 'section',
    className,
    ...rest
  },
  ref,
) {
  const [remaining, setRemaining] = useState(retryAfterSeconds ?? 0);

  useEffect(() => {
    setRemaining(retryAfterSeconds ?? 0);
    if (retryAfterSeconds === undefined || retryAfterSeconds <= 0) return;
    const timer = setInterval(() => {
      setRemaining((value) => (value <= 1 ? 0 : value - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [retryAfterSeconds]);

  const inline = size === 'inline';
  const waiting = remaining > 0;

  return (
    <div
      ref={ref}
      role="alert"
      className={cn(
        'flex flex-col items-center justify-center gap-3 text-center',
        inline ? 'p-4' : size === 'page' ? 'min-h-[320px] p-12' : 'p-8',
        className,
      )}
      {...rest}
    >
      <span className="flex size-12 items-center justify-center rounded-full bg-danger/15 text-danger">
        {icon ?? <CircleAlert aria-hidden="true" size={22} />}
      </span>
      <h2 className={cn('text-text', size === 'page' ? 'h2' : 'h3')}>{title}</h2>
      {description ? <p className="body max-w-reading-tight text-muted">{description}</p> : null}
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        <Button onClick={onRetry} variant="secondary" disabled={waiting}>
          {waiting
            ? `${strings.states.retryIn} ${remaining}${strings.states.secondsShort}`
            : retryLabel}
        </Button>
        {secondaryLabel && onSecondary ? (
          <Button onClick={onSecondary} variant="ghost">
            {secondaryLabel}
          </Button>
        ) : null}
      </div>
    </div>
  );
});

ErrorState.displayName = 'ErrorState';
