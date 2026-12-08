import { forwardRef } from 'react';
import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/utils/cn';

export interface PageHeaderProps extends HTMLAttributes<HTMLElement> {
  title: string;
  description?: string;
  actions?: ReactNode;
}

export const PageHeader = forwardRef<HTMLElement, PageHeaderProps>(function PageHeader(
  { title, description, actions, className, ...rest },
  ref,
) {
  return (
    <header
      ref={ref}
      className={cn('flex flex-wrap items-end justify-between gap-4 pb-8 pt-4 sm:pt-6', className)}
      {...rest}
    >
      <div className="min-w-0">
        <h1 className="text-page-title font-semibold text-text">{title}</h1>
        {description ? <p className="body mt-3 max-w-reading text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </header>
  );
});

PageHeader.displayName = 'PageHeader';
