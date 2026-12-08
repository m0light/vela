import { ArrowLeft } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { MediaGrid } from '@/components/media/media-grid';
import { QuickLookDialog } from '@/components/media/quick-look';
import { EmptyState, PageHeader, Skeleton } from '@/components/ui';
import { useCollection } from '@/features/title/use-title';
import { strings } from '@/lib/strings';
import type { MediaSummary } from '@/lib/types';

export default function CollectionPage(): React.JSX.Element {
  const { id } = useParams();
  const collectionId = Number(id ?? '');
  const valid = Number.isInteger(collectionId) && collectionId > 0;
  const query = useCollection(collectionId, valid);
  const [quickLook, setQuickLook] = useState<MediaSummary | null>(null);

  const items = useMemo(() => {
    const parts = query.data?.items ?? [];
    return [...parts].sort((left, right) =>
      (left.releaseDate ?? left.year ?? '').localeCompare(right.releaseDate ?? right.year ?? ''),
    );
  }, [query.data]);

  if (!valid) {
    return (
      <EmptyState
        size="page"
        title={strings.collection.notFoundTitle}
        description={strings.collection.notFoundBody}
      />
    );
  }

  if (query.isLoading) {
    return (
      <div className="mx-auto w-full max-w-content" role="status" aria-busy="true">
        <span className="sr-only">{strings.states.loading}</span>
        <div className="mb-8 space-y-3">
          <div className="skeleton-shimmer h-4 w-24 rounded-full" />
          <div className="skeleton-shimmer h-10 w-64 rounded-full" />
          <div className="skeleton-shimmer h-3 w-full max-w-reading rounded-full" />
        </div>
        <Skeleton variant="card" count={12} />
      </div>
    );
  }

  if (query.isError || !query.data) {
    return (
      <EmptyState
        size="page"
        title={strings.states.errorTitle}
        description={strings.states.errorBody}
      />
    );
  }

  const collection = query.data;
  const countLabel =
    items.length === 1
      ? strings.collection.countOne
      : strings.collection.countMany.replace('{count}', String(items.length));

  return (
    <section aria-label={collection.name} className="mx-auto w-full max-w-content">
      <Link
        to="/movies"
        className="mb-5 inline-flex items-center gap-1.5 rounded-full text-caption font-medium text-[var(--text-muted)] transition-colors hover:text-[var(--text)]"
      >
        <ArrowLeft size={13} aria-hidden="true" className="rtl:rotate-180" />
        {strings.collection.back}
      </Link>
      <PageHeader title={collection.name} description={collection.overview} className="pb-8" />
      <p className="mb-5 text-caption font-medium text-[var(--text-faint)]">{countLabel}</p>
      <MediaGrid items={items} onQuickLook={setQuickLook} />
      <QuickLookDialog item={quickLook} onClose={() => setQuickLook(null)} />
    </section>
  );
}
