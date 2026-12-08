import { useEffect, useState } from 'react';
import { Info, Star } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { MediaCard } from '@/components/media/media-card';
import { Rail } from '@/components/media/rail';
import { displayRating, formatVotes } from '@/components/media/rating';
import { EmptyState, ErrorState } from '@/components/ui';
import { useCachedImdbChartRating, useImdbRating } from '@/lib/api/imdb/hooks';
import { selectTrailer } from '@/lib/api/tmdb/mappers';
import { findSample } from '@/lib/api/offline/catalog';
import { errorMessage, needsSettings, retryAfterSeconds } from '@/lib/errors';
import { strings } from '@/lib/strings';
import {
  posterKey,
  skeletonRemainingMs,
  usePosterTransition,
} from '@/lib/transitions/poster-transition';
import type { MediaDetail, MediaSummary, MediaType } from '@/lib/types';
import { cn } from '@/lib/utils/cn';
import { CastRail } from './cast-rail';
import { DetailsPanel } from './details-panel';
import { countLabel, formatRuntime } from './format';
import { SeasonsSection } from './seasons-section';
import { seasonTotals, visibleSeasons } from './seasons';
import { TitleHero } from './title-hero';
import { TitleSkeleton } from './title-skeleton';
import { useImdbRelated, useRelatedTitles, useTitleDetail } from './use-title';

const CARD_WIDTH = 'w-[148px] shrink-0 snap-start sm:w-[164px]';

function parseMediaType(value: string | undefined): MediaType | null {
  if (value === 'movie' || value === 'tv') return value;
  return null;
}

function RelatedRail({
  title,
  items,
}: {
  title: string;
  items: MediaSummary[];
}): React.JSX.Element | null {
  if (items.length === 0) return null;

  return (
    <Rail title={title}>
      {items.slice(0, 20).map((item) => (
        <div key={`${item.mediaType}-${item.id}`} role="listitem" className={CARD_WIDTH}>
          <MediaCard item={item} />
        </div>
      ))}
    </Rail>
  );
}

function Storyline({ overview }: { overview: string }): React.JSX.Element {
  return (
    <section aria-labelledby="storyline-heading" className="max-w-[76ch]">
      <h2 id="storyline-heading" className="text-h2 font-semibold text-[var(--text)]">
        {strings.title.storyline}
      </h2>
      <p className="mt-4 text-body leading-7 text-[var(--text-muted)]">
        {overview || strings.title.noOverview}
      </p>
    </section>
  );
}

function SampleNotice(): React.JSX.Element {
  return (
    <section className="border-y border-border-strong py-4">
      <div className="flex items-center gap-2.5">
        <Info size={15} aria-hidden="true" className="text-faint" />
        <h2 className="text-small font-semibold text-text">{strings.title.sampleScreenTitle}</h2>
      </div>
      <p className="mt-2 max-w-reading text-caption leading-5 text-muted">
        {strings.title.sampleNotice}
      </p>
    </section>
  );
}

/** Compact score and facts block at the top of the sidebar. */
function RatingSummary({ detail }: { detail: MediaDetail }): React.JSX.Element | null {
  const fetched = useImdbRating(detail, detail.imdbId, !detail.imdbRating);
  const chart = useCachedImdbChartRating(detail.mediaType, detail.imdbId);
  const rating = displayRating(detail, fetched ?? chart);
  const totals = seasonTotals(detail.seasons);
  const seasons = totals?.seasons ?? detail.numberOfSeasons ?? null;
  const runtime = formatRuntime(detail.runtime);
  const facts = [
    detail.status || null,
    detail.year,
    seasons ? countLabel(seasons, strings.title.season, strings.title.seasonPlural) : null,
    detail.mediaType === 'movie' ? runtime : null,
  ].filter((value): value is string => Boolean(value));

  if (!rating && facts.length === 0) return null;

  return (
    <div>
      {rating ? (
        <>
          <p className="flex items-baseline gap-1.5">
            <Star
              size={14}
              aria-hidden="true"
              fill="currentColor"
              className="translate-y-px text-[var(--star)]"
            />
            <span className="text-h2 font-semibold tabular-nums text-text">
              {rating.value.toFixed(1)}
            </span>
            <span className="text-caption text-faint">{strings.title.ratingSuffix}</span>
          </p>
          <p className="mt-1 text-caption tabular-nums text-faint">
            {rating.votes > 0 ? `${formatVotes(rating.votes)} ${strings.title.votes} · ` : ''}
            {rating.label}
          </p>
        </>
      ) : null}
      {facts.length > 0 ? (
        <p className="mt-2 text-small leading-5 text-muted">{facts.join(' · ')}</p>
      ) : null}
    </div>
  );
}

/** Sidebar storyline with the full text one click away. */
function StorylinePanel({ overview }: { overview: string }): React.JSX.Element {
  const [expanded, setExpanded] = useState(false);
  return (
    <section aria-labelledby="storyline-panel-heading" className="border-t border-border pt-5">
      <h2 id="storyline-panel-heading" className="text-small font-semibold text-text">
        {strings.title.storyline}
      </h2>
      <p
        className={cn(
          'mt-2 max-w-reading text-small leading-6 text-muted',
          !expanded && 'line-clamp-4',
        )}
      >
        {overview || strings.title.noOverview}
      </p>
      {overview ? (
        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          className="mt-2 text-caption font-medium text-text underline underline-offset-4"
        >
          {expanded ? strings.title.showLess : strings.title.readMore}
        </button>
      ) : null}
    </section>
  );
}

function SeriesView({
  detail,
  recommendations,
  similar,
}: {
  detail: MediaDetail;
  recommendations: MediaSummary[];
  similar: MediaSummary[];
}): React.JSX.Element {
  const trailer = selectTrailer(detail.videos);

  return (
    <article className="mx-auto w-full max-w-content">
      <TitleHero detail={detail} trailer={trailer} />

      <div className="mt-9 grid gap-10 xl:grid-cols-[minmax(0,1fr)_340px] xl:gap-12">
        <div className="min-w-0 space-y-12 xl:col-start-1 xl:row-start-1">
          <SeasonsSection key={detail.id} detail={detail} />
          <CastRail cast={detail.cast} />
          <RelatedRail title={strings.title.recommended} items={recommendations} />
          <RelatedRail title={strings.title.similar} items={similar} />
        </div>

        <aside className="space-y-7 xl:sticky xl:top-6 xl:col-start-2 xl:row-start-1 xl:self-start">
          {detail.isSample ? <SampleNotice /> : null}
          <RatingSummary detail={detail} />
          <StorylinePanel overview={detail.overview} />
          <DetailsPanel detail={detail} />
        </aside>
      </div>
    </article>
  );
}

function FeatureView({
  detail,
  recommendations,
  similar,
}: {
  detail: MediaDetail;
  recommendations: MediaSummary[];
  similar: MediaSummary[];
}): React.JSX.Element {
  const trailer = selectTrailer(detail.videos);

  return (
    <article className="mx-auto w-full max-w-content">
      <TitleHero detail={detail} trailer={trailer} />

      <div className="mt-9 grid gap-10 xl:grid-cols-[minmax(0,1fr)_360px] xl:gap-12">
        <div className="min-w-0 space-y-12 xl:col-start-1 xl:row-start-1">
          <Storyline overview={detail.overview} />
          <CastRail cast={detail.cast} />
          <RelatedRail title={strings.title.recommended} items={recommendations} />
          <RelatedRail title={strings.title.similar} items={similar} />
        </div>

        <aside className="space-y-7 xl:sticky xl:top-6 xl:col-start-2 xl:row-start-1 xl:self-start">
          {detail.isSample ? <SampleNotice /> : <RatingSummary detail={detail} />}
          <DetailsPanel detail={detail} />
        </aside>
      </div>
    </article>
  );
}

function TitleView({ detail }: { detail: MediaDetail }): React.JSX.Element {
  const related = useRelatedTitles(detail);
  const imdbRelated = useImdbRelated(detail);
  const recommendations = imdbRelated.data?.length
    ? imdbRelated.data
    : (related.data?.recommendations ?? detail.recommendations);
  const recommendationKeys = new Set(recommendations.map((item) => `${item.mediaType}:${item.id}`));
  const similar = (related.data?.similar ?? detail.similar).filter(
    (item) => !recommendationKeys.has(`${item.mediaType}:${item.id}`),
  );

  return detail.mediaType === 'tv' && visibleSeasons(detail.seasons).length > 0 ? (
    <SeriesView detail={detail} recommendations={recommendations} similar={similar} />
  ) : (
    <FeatureView detail={detail} recommendations={recommendations} similar={similar} />
  );
}

function TitleNotFound(): React.JSX.Element {
  const navigate = useNavigate();
  return (
    <EmptyState
      size="page"
      title={strings.title.notFoundTitle}
      description={strings.title.notFoundBody}
      actionLabel={strings.actions.backHome}
      onAction={() => navigate('/')}
    />
  );
}

export function TitleScreen(): React.JSX.Element {
  const params = useParams();
  const navigate = useNavigate();
  const mediaType = parseMediaType(params.type);
  const id = Number(params.id ?? '');
  const sample = mediaType !== null && findSample(mediaType, id) !== null;
  const valid = mediaType !== null && Number.isInteger(id) && (id > 0 || sample);
  const detail = useTitleDetail(mediaType ?? 'movie', id, valid);
  const finishPosterTransition = usePosterTransition((state) => state.finish);
  const source = usePosterTransition((state) => state.source);
  const ownSource =
    source !== null && source.key === posterKey(mediaType ?? 'movie', id) ? source : null;
  const [skeletonReadyKey, setSkeletonReadyKey] = useState<string | null>(null);
  const skeletonHeld = ownSource !== null && skeletonReadyKey !== ownSource.key;

  // Keep the skeleton on screen for a fixed beat even when the detail data is
  // already cached. The shared-element handoff then takes the same time and
  // reads the same way on every press.
  useEffect(() => {
    if (!ownSource || skeletonReadyKey === ownSource.key) return;
    const remaining = skeletonRemainingMs(ownSource.startedAt);
    if (remaining <= 0) {
      setSkeletonReadyKey(ownSource.key);
      return;
    }
    const timer = window.setTimeout(() => setSkeletonReadyKey(ownSource.key), remaining);
    return () => window.clearTimeout(timer);
  }, [ownSource, skeletonReadyKey]);

  // A held poster must not outlive the skeleton when the request fails or the
  // title does not exist; in that case there will never be a hero to hand off to.
  useEffect(() => {
    if (!valid || detail.isError || (!detail.isLoading && !detail.data)) {
      finishPosterTransition();
    }
  }, [valid, detail.isError, detail.isLoading, detail.data, finishPosterTransition]);

  if (!valid) return <TitleNotFound />;
  if (detail.isLoading || skeletonHeld) {
    return <TitleSkeleton mediaType={mediaType ?? 'movie'} id={id} />;
  }

  if (detail.isError) {
    return (
      <ErrorState
        size="page"
        description={errorMessage(detail.error)}
        onRetry={() => void detail.refetch()}
        {...(retryAfterSeconds(detail.error) === undefined
          ? {}
          : { retryAfterSeconds: retryAfterSeconds(detail.error) })}
        {...(needsSettings(detail.error)
          ? {
              secondaryLabel: strings.actions.openSettings,
              onSecondary: () => navigate('/settings?tab=connections'),
            }
          : {})}
      />
    );
  }

  if (!detail.data) return <TitleNotFound />;

  return <TitleView detail={detail.data} />;
}
