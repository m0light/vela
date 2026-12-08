import { useInfiniteQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { InfiniteMediaGrid } from '@/components/media/infinite-media-grid';
import { Button, EmptyState, ErrorState, Input, Skeleton } from '@/components/ui';
import { useImdbSearch } from '@/lib/api/imdb/hooks';
import { offlineCatalog } from '@/lib/api/offline/catalog';
import { qk } from '@/lib/api/query-keys';
import { searchTitlesPage } from '@/lib/api/tmdb/endpoints';
import { errorMessage, needsSettings, retryAfterSeconds } from '@/lib/errors';
import { useIncludeAdult } from '@/lib/settings/use-include-adult';
import { useSecretStatus } from '@/lib/settings/use-secret-status';
import { useSettings } from '@/lib/settings/use-settings';
import { strings } from '@/lib/strings';
import type { MediaSummary } from '@/lib/types';
import { fuzzyScore } from '@/lib/utils/fuzzy';

/** Rank the bundled catalog with the same tolerance as live search. */
function offlineMatches(query: string): MediaSummary[] {
  return offlineCatalog
    .map((item) => ({ item, score: fuzzyScore(query, item.title) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || a.item.title.localeCompare(b.item.title))
    .map(({ item }) => item);
}

export default function SearchPage(): React.JSX.Element {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const query = (params.get('q') ?? '').trim();
  const [draft, setDraft] = useState(query);
  const { status, isLoading: statusLoading } = useSecretStatus();
  const { settings } = useSettings();
  const includeAdult = useIncludeAdult();
  const hasKey = status.tmdb;
  const locale = { language: settings.language, country: settings.country };

  useEffect(() => {
    setDraft(query);
  }, [query]);

  const search = useInfiniteQuery({
    queryKey: qk.infiniteSearch(query, locale.country, locale.language, includeAdult),
    queryFn: ({ pageParam, signal }) =>
      searchTitlesPage(query, locale, pageParam, { signal, includeAdult }),
    initialPageParam: 1,
    getNextPageParam: (lastPage) =>
      lastPage.page < lastPage.totalPages ? lastPage.page + 1 : undefined,
    enabled: hasKey && query.length > 0,
    staleTime: 60_000,
  });

  const imdbSearch = useImdbSearch(query, includeAdult, locale.language, hasKey);

  const fallback = useMemo(() => offlineMatches(query), [query]);
  const liveItems = useMemo(() => {
    const seen = new Set<string>();
    const items: MediaSummary[] = [];
    const pages = search.data?.pages ?? [];
    const merged = [
      ...(pages[0]?.items ?? []),
      ...(imdbSearch.data ?? []),
      ...pages.slice(1).flatMap((page) => page.items),
    ];
    for (const item of merged) {
      const key = `${item.mediaType}:${item.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      items.push(item);
    }
    return items;
  }, [search.data, imdbSearch.data]);
  const usingFallback = !statusLoading && (!hasKey || search.isError);
  const results: MediaSummary[] = usingFallback ? fallback : liveItems;
  const pendingImdb = hasKey && query.length > 0 && imdbSearch.isLoading;
  const loading =
    (statusLoading && query.length > 0) ||
    (hasKey && query.length > 0 && search.isLoading && !search.isError);
  const hasMore = hasKey && !search.isError && search.hasNextPage;
  const isFetchingMore = search.isFetchingNextPage;
  const nextPageError =
    search.isFetchNextPageError && search.error instanceof Error ? search.error : null;

  const loadMore = (): void => {
    if (search.hasNextPage && !search.isFetchingNextPage) void search.fetchNextPage();
  };

  const submit = (event: React.FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const next = draft.trim();
    setParams(next ? { q: next } : {});
  };

  const searchFor = (value: string): void => {
    setDraft(value);
    setParams({ q: value });
  };

  return (
    <section aria-labelledby="page-title" className="mx-auto w-full max-w-content">
      <header className="mb-8 pt-4 sm:pt-6">
        <h1 id="page-title" className="text-page-title font-semibold">
          {strings.search.title}
        </h1>
        <p className="mt-3 max-w-[68ch] text-body leading-6 text-muted">{strings.search.prompt}</p>
        <form
          role="search"
          onSubmit={submit}
          className="mt-6 flex max-w-[620px] items-center gap-2"
        >
          <Input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={strings.search.placeholder}
            aria-label={strings.search.placeholder}
            className="h-11 rounded-none border-0 border-b border-border bg-transparent px-0 focus-visible:border-text focus-visible:ring-0"
          />
          <Button type="submit" className="px-6">
            {strings.nav.search}
          </Button>
        </form>
      </header>

      {query === '' ? (
        <div className="py-10">
          <p className="text-center text-body text-muted">{strings.search.noQuery}</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            {strings.search.suggestions.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                onClick={() => searchFor(suggestion)}
                className="rounded-full px-3 py-2 text-small text-muted underline-offset-4 transition-colors hover:text-text hover:underline"
              >
                {suggestion}
              </button>
            ))}
          </div>
        </div>
      ) : loading ? (
        <div role="status" aria-busy="true">
          <span className="sr-only">{strings.states.loading}</span>
          <Skeleton variant="card" count={12} />
        </div>
      ) : hasKey && search.isError && fallback.length === 0 ? (
        <ErrorState
          size="page"
          description={errorMessage(search.error)}
          onRetry={() => void search.refetch()}
          {...(retryAfterSeconds(search.error) === undefined
            ? {}
            : { retryAfterSeconds: retryAfterSeconds(search.error) })}
          {...(needsSettings(search.error)
            ? {
                secondaryLabel: strings.actions.openSettings,
                onSecondary: () => navigate('/settings?tab=connections'),
              }
            : {})}
        />
      ) : results.length === 0 && pendingImdb ? (
        <p role="status" className="py-16 text-center text-body text-[var(--text-muted)]">
          {strings.search.imdbSearching}
        </p>
      ) : results.length === 0 ? (
        <EmptyState
          size="page"
          title={strings.search.noResultsTitle}
          description={strings.search.noResultsBody}
        />
      ) : (
        <>
          {usingFallback ? (
            <div
              role="status"
              className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 border-y border-border py-3"
            >
              <p className="flex-1 text-small text-muted">
                {hasKey ? strings.search.fallbackBanner : strings.search.missingKeyBanner}
              </p>
              {hasKey ? (
                <Button size="sm" variant="secondary" onClick={() => void search.refetch()}>
                  {strings.search.retry}
                </Button>
              ) : (
                <button
                  type="button"
                  onClick={() => navigate('/settings?tab=connections')}
                  className="text-small font-medium text-text underline-offset-4 hover:underline"
                >
                  {strings.search.settingsLink} →
                </button>
              )}
            </div>
          ) : null}
          {!usingFallback && (pendingImdb || (imdbSearch.data?.length ?? 0) > 0) ? (
            <p role="status" className="mb-4 text-caption text-muted">
              {pendingImdb ? strings.search.imdbSearching : strings.search.imdbMatches}
            </p>
          ) : null}
          <InfiniteMediaGrid
            items={results}
            hasMore={hasMore}
            isFetchingMore={isFetchingMore}
            onLoadMore={loadMore}
            showSampleBadge={usingFallback}
            {...(usingFallback ? {} : { resultCount: results.length })}
            {...(nextPageError
              ? { loadMoreError: errorMessage(nextPageError), onRetry: loadMore }
              : {})}
          />
        </>
      )}
    </section>
  );
}
