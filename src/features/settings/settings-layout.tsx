import type { ReactNode } from 'react';
import { cn } from '@/lib/utils/cn';

/**
 * One settings workspace, rendered directly on the page. Sections never sit
 * inside a panel: the heading, a single hairline and open rows carry the
 * structure, so the controls (not their containers) are what the eye lands on.
 */
export function SettingsSection({
  id,
  title,
  description,
  actions,
  children,
  className,
}: {
  id: string;
  title: string;
  description: string;
  actions?: ReactNode | undefined;
  children: ReactNode;
  className?: string | undefined;
}): React.JSX.Element {
  const titleId = `${id}-title`;

  return (
    <section
      id={id}
      aria-labelledby={titleId}
      tabIndex={-1}
      className={cn('scroll-mt-6 focus:outline-none', className)}
    >
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 border-b border-border pb-6">
        <div className="min-w-0">
          <h2 id={titleId} className="h2 text-text">
            {title}
          </h2>
          <p className="body mt-2 max-w-reading text-muted">{description}</p>
        </div>
        {actions ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>
        ) : null}
      </header>
      <div className="mt-7 space-y-9 sm:mt-8">{children}</div>
    </section>
  );
}

/** A labelled row group: a micro label over one open, hairline-divided list. */
export function SettingsGroup({
  title,
  description,
  className,
  children,
}: {
  title?: string | undefined;
  description?: string | undefined;
  className?: string | undefined;
  children: ReactNode;
}): React.JSX.Element {
  return (
    <div className={cn(className)}>
      {title ? (
        <div className="pb-3">
          <h3 className="micro text-faint">{title}</h3>
          {description ? <p className="mt-1 text-caption text-muted">{description}</p> : null}
        </div>
      ) : null}
      <div className="border-t border-border">
        <div className="divide-y divide-border">{children}</div>
      </div>
    </div>
  );
}

/** Short inline explanation; sits on the page rather than inside a tinted box. */
export function SettingsNote({
  icon,
  children,
  className,
}: {
  icon?: ReactNode | undefined;
  children: ReactNode;
  className?: string | undefined;
}): React.JSX.Element {
  return (
    <div className={cn('flex gap-2.5 text-caption leading-5 text-muted', className)}>
      {icon ? <span className="mt-0.5 shrink-0 text-faint">{icon}</span> : null}
      <p className="min-w-0 max-w-reading">{children}</p>
    </div>
  );
}
