import { type ReactNode } from 'react';
import { EmptyState } from '@/components/ui';
import { strings } from '@/lib/strings';

interface PlaceholderPageProps {
  title: string;
  description: string;
  children?: ReactNode;
}

/**
 * Honest "not available yet" screen. It must never imitate a loading state:
 * a permanent skeleton reads as a broken page.
 */
export function PlaceholderPage({
  title,
  description,
  children,
}: PlaceholderPageProps): React.JSX.Element {
  return (
    <section aria-labelledby="page-title" className="mx-auto max-w-dev">
      <header className="mb-8 pt-4 sm:pt-6">
        <h1 id="page-title" className="text-page-title font-semibold">
          {title}
        </h1>
        <p className="mt-3 max-w-[68ch] text-body leading-6 text-muted">{description}</p>
      </header>
      {children ?? (
        <EmptyState
          size="page"
          title={strings.states.notAvailableTitle}
          description={strings.states.notAvailableBody}
        />
      )}
    </section>
  );
}
