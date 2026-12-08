import { Inbox } from 'lucide-react';
import { forwardRef } from 'react';
import type { HTMLAttributes, ReactNode } from 'react';
import { strings } from '@/lib/strings';
import { cn } from '@/lib/utils/cn';
import { Button } from './button';

export interface EmptyStateProps extends HTMLAttributes<HTMLDivElement> {
  title?: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  icon?: ReactNode;
  size?: 'page' | 'section';
}

export const EmptyState = forwardRef<HTMLDivElement, EmptyStateProps>(function EmptyState(
  {
    title = strings.states.emptyTitle,
    description = strings.states.emptyBody,
    actionLabel,
    onAction,
    icon,
    size = 'section',
    className,
    ...rest
  },
  ref,
) {
  return (
    <div
      ref={ref}
      className={cn(
        'flex flex-col items-center justify-center gap-3 text-center',
        size === 'page' ? 'min-h-[320px] p-12' : 'p-8',
        className,
      )}
      {...rest}
    >
      <span className="flex size-12 items-center justify-center rounded-full bg-bg-raised text-muted">
        {icon ?? <Inbox aria-hidden="true" size={22} />}
      </span>
      <h2 className={cn('text-text', size === 'page' ? 'h2' : 'h3')}>{title}</h2>
      {description ? <p className="body max-w-reading-tight text-muted">{description}</p> : null}
      {onAction && actionLabel ? (
        <Button className="mt-2" onClick={onAction} variant="secondary">
          {actionLabel}
        </Button>
      ) : null}
    </div>
  );
});

EmptyState.displayName = 'EmptyState';
