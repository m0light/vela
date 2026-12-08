import { ExternalLink } from 'lucide-react';
import { usePlatform } from '@/lib/platform/provider';
import { strings } from '@/lib/strings';
import type { MediaDetail } from '@/lib/types';
import { isSafeExternalUrl } from '@/lib/utils/url';
import { formatRuntime } from './format';

export function DetailsPanel({ detail }: { detail: MediaDetail }): React.JSX.Element {
  const platform = usePlatform();
  const runtime = formatRuntime(detail.runtime);
  const rows: { label: string; value: string | null }[] = [
    { label: strings.title.status, value: detail.status || null },
    { label: strings.title.runtimeLabel, value: runtime },
    { label: strings.title.language, value: detail.originalLanguage?.toUpperCase() ?? null },
    { label: strings.title.certification, value: detail.certification ?? null },
  ];
  const visible = rows.filter((row): row is { label: string; value: string } => Boolean(row.value));

  const imdbUrl = detail.imdbId ? `https://www.imdb.com/title/${detail.imdbId}/` : null;
  const homepage = detail.homepage && isSafeExternalUrl(detail.homepage) ? detail.homepage : null;

  if (visible.length === 0 && !imdbUrl && !homepage) return <></>;

  return (
    <section aria-labelledby="details-heading" className="border-t border-border pt-5">
      <h2 id="details-heading" className="text-small font-semibold text-text">
        {strings.title.details}
      </h2>
      {visible.length > 0 ? (
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3">
          {visible.map((row) => (
            <div key={row.label} className="min-w-0">
              <dt className="text-caption text-faint">{row.label}</dt>
              <dd className="mt-0.5 truncate text-small text-text">{row.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      {imdbUrl || homepage ? (
        <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 border-t border-border pt-3">
          {imdbUrl ? (
            <button
              type="button"
              onClick={() => void platform.openExternal(imdbUrl)}
              className="inline-flex items-center gap-1.5 text-caption font-medium text-muted underline-offset-4 hover:text-text hover:underline"
            >
              {strings.title.imdb} <ExternalLink size={12} aria-hidden="true" />
            </button>
          ) : null}
          {homepage ? (
            <button
              type="button"
              onClick={() => void platform.openExternal(homepage)}
              className="inline-flex items-center gap-1.5 text-caption font-medium text-muted underline-offset-4 hover:text-text hover:underline"
            >
              {strings.title.officialSite} <ExternalLink size={12} aria-hidden="true" />
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
