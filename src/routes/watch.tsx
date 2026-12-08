import { useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { EmptyState } from '@/components/ui';
import { strings } from '@/lib/strings';

/** A standalone player route exists for future direct links; nothing links here yet. */
export default function WatchPage(): React.JSX.Element {
  const { sourceId } = useParams();

  useEffect(() => {
    document.title = `${strings.title.notFoundTitle} · ${strings.app.name}`;
  }, []);

  return (
    <main className="grid min-h-dvh place-items-center bg-[var(--bg)] p-8">
      <EmptyState
        size="page"
        title={strings.states.notAvailableTitle}
        description={`${strings.states.notAvailableBody}${sourceId ? ` (${sourceId})` : ''}`}
        actionLabel={strings.actions.backHome}
        onAction={() => {
          window.location.hash = '#/';
        }}
      />
    </main>
  );
}
