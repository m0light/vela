import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { Artwork } from '@/components/media/artwork';
import { MediaCard } from '@/components/media/media-card';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui';
import { formatAirDate } from '@/features/title/format';
import { usePersonDetail } from '@/features/title/use-title';
import { errorMessage } from '@/lib/errors';
import { strings } from '@/lib/strings';
import { cn } from '@/lib/utils/cn';
import { initials } from '@/lib/utils/initials';

/** Long biographies are clamped until the reader asks for the rest. */
const BIO_PREVIEW_LENGTH = 520;

export default function PersonPage(): React.JSX.Element {
  const { id } = useParams();
  const personId = Number(id ?? '');
  const valid = Number.isInteger(personId) && personId > 0;
  const person = usePersonDetail(personId, valid);
  const [expanded, setExpanded] = useState(false);

  if (!valid) {
    return (
      <EmptyState
        size="page"
        title={strings.states.notFoundTitle}
        description={strings.states.notFoundBody}
      />
    );
  }

  if (person.isLoading) {
    return (
      <div className="mx-auto w-full max-w-content" aria-busy="true">
        <div className="bleed-page flex gap-6 px-page pb-10 pt-24">
          <div className="skeleton-shimmer aspect-[2/3] w-[168px] shrink-0 rounded-lg" />
          <div className="max-w-md flex-1 space-y-3 pt-8">
            <Skeleton variant="text" count={3} />
          </div>
        </div>
        <div className="mt-10">
          <Skeleton variant="card" count={6} />
        </div>
      </div>
    );
  }

  if (person.isError) {
    return (
      <ErrorState
        size="page"
        description={errorMessage(person.error)}
        onRetry={() => void person.refetch()}
      />
    );
  }

  if (!person.data) {
    return (
      <EmptyState
        size="page"
        title={strings.states.notFoundTitle}
        description={strings.title.noCredits}
      />
    );
  }

  const detail = person.data;
  const born = formatAirDate(detail.birthday);
  const facts = [
    born ? `${strings.title.born} ${born}` : null,
    detail.placeOfBirth,
  ].filter((value): value is string => Boolean(value));
  const biography = detail.biography?.trim() ?? '';
  const longBiography = biography.length > BIO_PREVIEW_LENGTH;

  return (
    <article className="mx-auto w-full max-w-content">
      <header className="bleed-page relative isolate overflow-hidden">
        <div aria-hidden="true" className="absolute inset-0">
          {detail.profilePath ? (
            <Artwork
              path={detail.profilePath}
              alt=""
              size="w780"
              srcSizes={['w500', 'w780']}
              sizes="100vw"
              priority
              className="scale-110 opacity-25 blur-3xl"
            />
          ) : (
            <div className="h-full w-full bg-gradient-to-br from-bg-raised via-bg to-bg" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-bg via-bg/70 to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-r from-bg/70 via-transparent to-transparent rtl:bg-gradient-to-l" />
        </div>

        <div className="relative flex flex-col gap-7 px-page pb-10 pt-24 sm:flex-row sm:items-start">
          <div className="w-[150px] shrink-0 overflow-hidden rounded-lg border border-border bg-bg-raised shadow-card sm:w-[186px]">
            <div className="aspect-[2/3]">
              <Artwork
                path={detail.profilePath}
                alt={detail.name}
                size="w342"
                srcSizes={['w342', 'w500']}
                sizes="186px"
                priority
                fallback={
                  <span className="grid h-full place-items-center text-h1 font-semibold text-faint">
                    {initials(detail.name)}
                  </span>
                }
              />
            </div>
          </div>

          <div className="min-w-0 max-w-[76ch] flex-1">
            <p className="text-micro font-medium uppercase tracking-[0.2em] text-muted">
              {detail.knownForDepartment || strings.title.person}
            </p>
            <h1 className="mt-2 text-hero font-semibold text-text">{detail.name}</h1>
            {facts.length > 0 ? (
              <p className="mt-3 text-small text-muted">{facts.join(' · ')}</p>
            ) : null}

            <section
              aria-labelledby="biography-heading"
              className="mt-6 border-t border-border pt-5"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <h2 id="biography-heading" className="text-h3 font-semibold text-text">
                  {strings.title.biography}
                </h2>
                {longBiography ? (
                  <button
                    type="button"
                    onClick={() => setExpanded((value) => !value)}
                    className="text-caption font-medium text-text underline underline-offset-4"
                  >
                    {expanded ? strings.title.showLess : strings.title.readMore}
                  </button>
                ) : null}
              </div>
              <p
                className={cn(
                  'mt-3 whitespace-pre-line text-body leading-7 text-muted',
                  longBiography && !expanded && 'line-clamp-6 sm:line-clamp-3',
                )}
              >
                {biography || strings.title.noBiography}
              </p>
            </section>
          </div>
        </div>
      </header>

      <div className="pt-10">
        <section aria-labelledby="known-for-heading">
          <h2 id="known-for-heading" className="text-h2 font-semibold text-text">
            {strings.title.knownFor}
          </h2>
          {detail.knownFor.length === 0 ? (
            <EmptyState title={strings.states.emptyTitle} description={strings.title.noCredits} />
          ) : (
            <div
              role="list"
              aria-label={strings.title.knownFor}
              className="mt-6 grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6"
            >
              {detail.knownFor.map((item) => (
                <div key={`${item.mediaType}-${item.id}`} role="listitem">
                  <MediaCard item={item} />
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </article>
  );
}
