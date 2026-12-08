import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { QuickLookDialog } from '@/components/media/quick-look';
import { Button, EmptyState, PageHeader, Skeleton } from '@/components/ui';
import { progressPercent, useProgressList } from '@/features/library/use-library';
import type { AnimeSummary } from '@/lib/api/anilist/types';
import { useInfiniteScroll } from '@/lib/hooks/use-infinite-scroll';
import { useSecretStatus } from '@/lib/settings/use-secret-status';
import { useSettings } from '@/lib/settings/use-settings';
import { strings } from '@/lib/strings';
import type { MediaSummary } from '@/lib/types';
import {
  emptyAnimeState,
  readAnimeState,
  thisSeasonState,
  toAnimeFilters,
  writeAnimeState,
  type AnimeState,
} from './anime-filters';
import { AnimeFilterBar } from './anime-filter-bar';
import { AnimeGrid } from './anime-grid';
import { AnimeInfoDialog } from './anime-info-dialog';
import { useAnimeInfinite } from './use-anime';

function limitedBanner(onOpenSettings: () => void): React.JSX.Element {
  return (
    <div
      role="status"
      className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 border-y border-border py-3"
    >
      <span className="text-caption font-semibold text-text">{strings.home.limitedTitle}</span>
      <p className="flex-1 text-small text-muted">{strings.home.limitedBody}</p>
      <Button size="sm" variant="secondary" onClick={onOpenSettings}>
        {strings.home.addKey}
      </Button>
    </div>
  );
}

export function AnimeScreen(): React.JSX.Element {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { status, isLoading: statusLoading } = useSecretStatus();
  const hasKey = status.tmdb && !statusLoading;

  const state = useMemo(() => readAnimeState(params), [params]);
  const filters = useMemo(() => toAnimeFilters(state), [state]);
  const catalog = useAnimeInfinite(filters, hasKey);
  const progress = useProgressList();
  const { settings } = useSettings();
  const [infoAnime, setInfoAnime] = useState<AnimeSummary | null>(null);
  const [quickLook, setQuickLook] = useState<MediaSummary | null>(null);

  const resultsRef = useRef<HTMLDivElement>(null);
  const signature = params.toString();
  const lastSignature = useRef(signature);
  useEffect(() => {
    if (lastSignature.current === signature) return;
    lastSignature.current = signature;
    const element = resultsRef.current;
    if (element && typeof element.scrollIntoView === 'function') {
      element.scrollIntoView({
        block: 'start',
        behavior: settings.reduceMotion ? 'auto' : 'smooth',
      });
    }
  }, [signature, settings.reduceMotion]);

  const sentinelRef = useInfiniteScroll(
    catalog.loadMore,
    catalog.hasMore && !catalog.isFetchingMore && catalog.nextPageError === null,
  );

  const progressMap = useMemo(() => {
    const map: Record<string, number> = {};
    for (const row of progress.rows) {
      const key = `${row.mediaType}:${row.tmdbId}`;
      map[key] = Math.max(map[key] ?? 0, Math.round(progressPercent(row)));
    }
    return map;
  }, [progress.rows]);

  const commit = (next: AnimeState): void => {
    setParams(writeAnimeState(next), { replace: true });
  };
  const update = (patch: Partial<AnimeState>): void => {
    commit({ ...state, ...patch });
  };
  const openSettings = (): void => {
    navigate('/settings?tab=connections');
  };

  return (
    <section aria-label={strings.nav.anime} className="mx-auto w-full max-w-content">
      <PageHeader
        title={strings.anime.title}
        description={strings.anime.description}
        className="pb-6"
        {...(hasKey
          ? {
              actions: (
                <Button variant="secondary" size="sm" onClick={() => commit(thisSeasonState())}>
                  {strings.anime.thisSeason}
                </Button>
              ),
            }
          : {})}
      />

      {statusLoading ? (
        <div role="status" aria-busy="true">
          <span className="sr-only">{strings.states.loading}</span>
          <Skeleton variant="card" count={12} />
        </div>
      ) : !hasKey ? (
        <>
          {limitedBanner(openSettings)}
          <EmptyState
            title={strings.anime.keyRequiredTitle}
            description={strings.anime.keyRequiredBody}
            actionLabel={strings.home.addKey}
            onAction={openSettings}
          />
        </>
      ) : (
        <>
          <AnimeFilterBar
            state={state}
            onChange={update}
            onReset={() => commit(emptyAnimeState())}
          />

          <div
            ref={resultsRef}
            className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] py-3"
          >
            <p className="text-caption font-medium text-muted">
              {catalog.total} {strings.anime.results}
            </p>
            <p className="text-caption font-semibold text-text">{strings.title.anilist}</p>
          </div>

          {catalog.isError ? (
            <div
              role="alert"
              className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 border-y border-warning/25 bg-warning/5 py-3"
            >
              <span className="text-caption font-semibold text-warning">
                {strings.anime.errorTitle}
              </span>
              <p className="flex-1 text-small text-muted">{strings.anime.errorBody}</p>
              <Button size="sm" variant="secondary" onClick={catalog.retry}>
                {strings.actions.retry}
              </Button>
            </div>
          ) : catalog.isLoading ? (
            <div role="status" aria-busy="true">
              <span className="sr-only">{strings.states.loading}</span>
              <Skeleton variant="card" count={12} />
            </div>
          ) : catalog.items.length === 0 ? (
            <div role="status" className="border-y border-border py-16 text-center">
              <p className="text-body text-muted">{strings.anime.empty}</p>
            </div>
          ) : (
            <>
              <AnimeGrid
                items={catalog.items}
                progress={progressMap}
                onOpenInfo={setInfoAnime}
                onQuickLook={setQuickLook}
              />
              <div ref={sentinelRef} aria-hidden="true" className="h-px" />
              {catalog.nextPageError ? (
                <div role="alert" className="mt-6 flex flex-col items-center gap-2">
                  <p className="text-small text-danger">{strings.anime.loadMoreFailed}</p>
                  <Button variant="secondary" onClick={catalog.loadMore}>
                    {strings.actions.retry}
                  </Button>
                </div>
              ) : catalog.hasMore ? (
                <div className="mt-6 flex justify-center">
                  <Button
                    variant="secondary"
                    loading={catalog.isFetchingMore}
                    onClick={catalog.loadMore}
                  >
                    {strings.actions.loadMore}
                  </Button>
                </div>
              ) : (
                <p role="status" className="mt-6 text-center text-small text-muted">
                  {strings.states.endOfResults}
                </p>
              )}
            </>
          )}

          <p className="mt-8 text-caption text-faint">{strings.anime.attribution}</p>
        </>
      )}

      <AnimeInfoDialog anime={infoAnime} onClose={() => setInfoAnime(null)} />
      <QuickLookDialog item={quickLook} onClose={() => setQuickLook(null)} />
    </section>
  );
}
