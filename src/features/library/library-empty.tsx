import type { ReactNode } from 'react';
import { cn } from '@/lib/utils/cn';

/** A calm, deliberately empty shelf with room for a primary and a secondary path. */
export function LibraryEmpty({
  icon,
  title,
  description,
  actions,
  hint,
  className,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  actions?: ReactNode | undefined;
  hint?: ReactNode | undefined;
  className?: string | undefined;
}): React.JSX.Element {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-4 py-16 text-center sm:py-24',
        className,
      )}
    >
      <span className="grid size-14 place-items-center rounded-full bg-bg-raised text-muted">
        {icon}
      </span>
      <div className="max-w-reading-tight">
        <h2 className="h3 text-text">{title}</h2>
        <p className="body mt-2 text-muted">{description}</p>
      </div>
      {actions ? <div className="mt-1 flex flex-wrap justify-center gap-2">{actions}</div> : null}
      {hint ? <p className="text-caption text-faint">{hint}</p> : null}
    </div>
  );
}
