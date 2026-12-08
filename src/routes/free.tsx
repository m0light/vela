import { ExternalLink, Play } from 'lucide-react';
import { useState } from 'react';
import { Artwork } from '@/components/media/artwork';
import { Badge, Button, Dialog, EmptyState, PageHeader } from '@/components/ui';
import { publicDomainCatalog, type PublicDomainItem } from '@/lib/api/offline/catalog';
import { usePlatform } from '@/lib/platform/provider';
import { strings } from '@/lib/strings';

function PublicDomainCard({ item }: { item: PublicDomainItem }): React.JSX.Element {
  const platform = usePlatform();
  const [open, setOpen] = useState(false);

  return (
    <article className="group">
      <div className="relative aspect-video overflow-hidden rounded-md bg-bg-raised">
        <Artwork
          path={null}
          alt=""
          size="w500"
          fallback={
            <span className="grid h-full place-items-center text-h3 font-semibold text-[var(--text-muted)]">
              {item.title.slice(0, 1)}
            </span>
          }
        />
      </div>
      <div className="space-y-2 pt-3">
        <div className="flex items-start justify-between gap-2">
          <h2 className="text-body font-semibold text-[var(--text)]">{item.title}</h2>
          <Badge variant="success">{strings.samples.rightsVerified}</Badge>
        </div>
        <p className="text-caption text-[var(--text-muted)]">
          {item.year}
          {item.creator ? ` · ${item.creator}` : ''}
        </p>
        <p className="line-clamp-3 text-small leading-5 text-[var(--text-muted)]">
          {item.overview}
        </p>
        <p className="text-caption leading-4 text-[var(--text-faint)]">{item.rights}</p>
        <div className="flex flex-wrap gap-2 pt-1">
          {item.videoUrl ? (
            <Button size="sm" onClick={() => setOpen(true)}>
              <Play size={15} aria-hidden="true" /> {strings.actions.play}
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="secondary"
            onClick={() => void platform.openExternal(item.sourceUrl)}
          >
            <ExternalLink size={15} aria-hidden="true" /> archive.org
          </Button>
        </div>
      </div>
      {item.videoUrl ? (
        <Dialog open={open} onOpenChange={setOpen} title={item.title} description={item.rights}>
          <video
            className="aspect-video w-full rounded-md bg-media-deep"
            controls
            autoPlay
            src={item.videoUrl}
          />
        </Dialog>
      ) : null}
    </article>
  );
}

export default function FreePage(): React.JSX.Element {
  return (
    <section aria-labelledby="page-title" className="mx-auto w-full max-w-content">
      <PageHeader title={strings.nav.free} description={strings.samples.description} />
      {publicDomainCatalog.length === 0 ? (
        <EmptyState
          size="page"
          title={strings.samples.emptyTitle}
          description={strings.samples.emptyBody}
        />
      ) : (
        <div
          role="list"
          aria-label={strings.nav.free}
          className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3"
        >
          {publicDomainCatalog.map((item) => (
            <div key={item.id} role="listitem">
              <PublicDomainCard item={item} />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
