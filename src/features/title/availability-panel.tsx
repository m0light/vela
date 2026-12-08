import { useState } from 'react';
import { ExternalLink, MonitorPlay } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Artwork } from '@/components/media/artwork';
import { Button, ErrorState, Skeleton } from '@/components/ui';
import { errorMessage, needsSettings, retryAfterSeconds } from '@/lib/errors';
import { usePlatform } from '@/lib/platform/provider';
import { strings } from '@/lib/strings';
import type { AvailabilityOffer, MediaType, OfferType } from '@/lib/types';
import { useAvailability } from './use-title';

const OFFER_ORDER: OfferType[] = ['free', 'ads', 'flatrate', 'rent', 'buy'];

function ProviderRow({
  offer,
  link,
}: {
  offer: AvailabilityOffer;
  link: string | null;
}): React.JSX.Element {
  const platform = usePlatform();
  const content = (
    <>
      <span className="size-8 shrink-0 overflow-hidden rounded-md bg-bg-raised">
        <Artwork
          path={offer.logoPath}
          alt=""
          size="w92"
          fallback={<span className="block size-8" />}
        />
      </span>
      <span className="min-w-0 flex-1 truncate text-small font-medium text-text">
        {offer.providerName}
      </span>
      {link ? (
        <ExternalLink
          size={13}
          aria-hidden="true"
          className="shrink-0 text-faint transition-colors group-hover:text-text"
        />
      ) : null}
    </>
  );

  if (link) {
    return (
      <li>
        <button
          type="button"
          onClick={() => void platform.openExternal(link)}
          className="group -mx-2 flex w-[calc(100%+var(--space-4))] items-center gap-3 rounded-md px-2 py-2 text-left transition-colors hover:bg-bg-hover"
        >
          {content}
        </button>
      </li>
    );
  }

  return <li className="-mx-2 flex items-center gap-3 rounded-md px-2 py-2">{content}</li>;
}

export function AvailabilityPanel({
  mediaType,
  id,
}: {
  mediaType: MediaType;
  id: number;
}): React.JSX.Element {
  const platform = usePlatform();
  const navigate = useNavigate();
  const query = useAvailability(mediaType, id, true);
  const availability = query.data;
  const link = availability?.link ?? null;
  const [showAll, setShowAll] = useState(false);

  const groups = OFFER_ORDER.map((type) => ({
    type,
    offers: (availability?.offers ?? []).filter((offer) => offer.type === type),
  })).filter((group) => group.offers.length > 0);

  const totalOffers = groups.reduce((sum, group) => sum + group.offers.length, 0);
  const visibleOffers = groups.reduce((sum, group) => sum + Math.min(3, group.offers.length), 0);
  const canExpand = totalOffers > visibleOffers;

  return (
    <section
      id="availability"
      aria-labelledby="availability-heading"
      className="border-t border-border pt-5"
    >
      <div className="flex items-center gap-2.5">
        <MonitorPlay size={15} aria-hidden="true" className="text-faint" />
        <h2 id="availability-heading" className="text-small font-semibold text-text">
          {strings.title.whereToWatch}
        </h2>
        {availability?.country ? (
          <span className="ms-auto text-caption font-medium text-faint">
            {availability.country}
          </span>
        ) : null}
      </div>

      {query.isLoading ? (
        <div className="mt-4">
          <Skeleton variant="text" count={5} />
        </div>
      ) : query.isError ? (
        <ErrorState
          size="inline"
          description={errorMessage(query.error)}
          onRetry={() => void query.refetch()}
          {...(retryAfterSeconds(query.error) === undefined
            ? {}
            : { retryAfterSeconds: retryAfterSeconds(query.error) })}
          {...(needsSettings(query.error)
            ? {
                secondaryLabel: strings.actions.openSettings,
                onSecondary: () => navigate('/settings?tab=connections'),
              }
            : {})}
        />
      ) : groups.length === 0 ? (
        <p className="mt-3 text-caption leading-5 text-muted">{strings.title.noOffers}</p>
      ) : (
        <div className="mt-4 space-y-4">
          {groups.map((group) => {
            const offers = showAll ? group.offers : group.offers.slice(0, 3);
            return (
              <div key={group.type}>
                <p className="text-caption font-medium text-faint">
                  {strings.title.offerTypes[group.type]}
                </p>
                <ul className="mt-2 space-y-1.5">
                  {offers.map((offer) => (
                    <ProviderRow
                      key={`${group.type}-${offer.providerId}`}
                      offer={offer}
                      link={link}
                    />
                  ))}
                </ul>
              </div>
            );
          })}
          {canExpand ? (
            <button
              type="button"
              onClick={() => setShowAll((value) => !value)}
              className="w-full py-2 text-caption font-medium text-muted underline-offset-4 transition-colors hover:text-text hover:underline"
            >
              {showAll ? strings.title.showFewer : strings.title.showAllOffers}
            </button>
          ) : null}
        </div>
      )}

      {link ? (
        <Button
          className="mt-4 w-full"
          variant="secondary"
          onClick={() => {
            void platform.openExternal(link);
          }}
        >
          {strings.title.openOnJustWatch}
          <ExternalLink size={14} aria-hidden="true" />
        </Button>
      ) : null}

      <p className="mt-4 border-t border-border pt-3 text-caption leading-4 text-faint">
        {strings.title.availabilityAttribution}
      </p>
    </section>
  );
}
