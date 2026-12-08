import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { useSearchParams } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { strings } from '@/lib/strings';
import { anilistPageResponse, frierenRaw, untitledRaw } from '@/test/fixtures/anilist';
import { server } from '@/test/msw';
import { createTestPlatform, renderWithProviders } from '@/test/render';
import { AnimeScreen } from './anime-screen';

const ANILIST = 'https://graphql.anilist.co';

afterEach(() => {
  vi.unstubAllEnvs();
});

function tvDetail(): Response {
  return HttpResponse.json({
    id: 209867,
    name: 'Frieren: Beyond Journey’s End',
    overview: '',
    poster_path: null,
    backdrop_path: null,
    first_air_date: '2023-09-29',
    vote_average: 8.6,
    vote_count: 100,
    genres: [{ id: 16, name: 'Animation' }],
    seasons: [],
  });
}

function SearchProbe(): React.JSX.Element {
  const [params] = useSearchParams();
  return <span data-testid="query">{params.toString()}</span>;
}

describe('AnimeScreen', () => {
  it('renders mapped anime and links to the TMDB title page', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    server.use(
      http.post(ANILIST, () => HttpResponse.json(anilistPageResponse([frierenRaw]))),
      http.get('https://api.themoviedb.org/3/tv/209867', tvDetail),
    );

    renderWithProviders(<AnimeScreen />, {
      platform: createTestPlatform({ tmdbSource: 'builtin' }),
      route: '/anime',
    });

    expect(
      await screen.findByRole('heading', { level: 1, name: strings.anime.title }),
    ).toBeInTheDocument();
    const card = await screen.findByRole('link', { name: /Frieren/ });
    expect(card).toHaveAttribute('href', '/title/tv/209867');
  });

  it('opens quick look for a mapped card', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    server.use(
      http.post(ANILIST, () => HttpResponse.json(anilistPageResponse([frierenRaw]))),
      http.get('https://api.themoviedb.org/3/tv/209867', tvDetail),
    );

    renderWithProviders(<AnimeScreen />, {
      platform: createTestPlatform({ tmdbSource: 'builtin' }),
      route: '/anime',
    });

    const quickLook = await screen.findByRole('button', {
      name: new RegExp(strings.actions.quickLook),
    });
    await userEvent.click(quickLook);
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('writes filter changes to the URL', async () => {
    server.use(http.post(ANILIST, () => HttpResponse.json(anilistPageResponse([]))));

    renderWithProviders(
      <>
        <AnimeScreen />
        <SearchProbe />
      </>,
      {
        platform: createTestPlatform({ tmdbSource: 'builtin' }),
        route: '/anime',
      },
    );

    const sort = await screen.findByLabelText(strings.anime.filters.sort);
    await userEvent.selectOptions(sort, 'TRENDING_DESC');
    await waitFor(() =>
      expect(screen.getByTestId('query').textContent).toContain('sort=TRENDING_DESC'),
    );
  });

  it('opens the info dialog for an unmapped anime', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    server.use(
      http.post(ANILIST, () => HttpResponse.json(anilistPageResponse([untitledRaw]))),
      http.get('https://api.themoviedb.org/3/search/tv', () =>
        HttpResponse.json({ page: 1, total_pages: 1, total_results: 0, results: [] }),
      ),
      http.get('https://api.themoviedb.org/3/search/movie', () =>
        HttpResponse.json({ page: 1, total_pages: 1, total_results: 0, results: [] }),
      ),
    );

    renderWithProviders(<AnimeScreen />, {
      platform: createTestPlatform({ tmdbSource: 'builtin' }),
      route: '/anime',
    });

    const card = await screen.findByRole('button', { name: /AniList only/ });
    await userEvent.click(card);
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('gates the screen without a TMDB key and makes no AniList request', async () => {
    let calls = 0;
    server.use(
      http.post(ANILIST, () => {
        calls += 1;
        return HttpResponse.json(anilistPageResponse([]));
      }),
    );

    renderWithProviders(<AnimeScreen />, {
      platform: createTestPlatform({ tmdbSource: 'none' }),
      route: '/anime',
    });

    expect(await screen.findByText(strings.anime.keyRequiredTitle)).toBeInTheDocument();
    expect(calls).toBe(0);
  });

  it('shows a retry state when AniList fails', async () => {
    server.use(http.post(ANILIST, () => new HttpResponse(null, { status: 503 })));

    renderWithProviders(<AnimeScreen />, {
      platform: createTestPlatform({ tmdbSource: 'builtin' }),
      route: '/anime',
    });

    expect(await screen.findByText(strings.anime.errorTitle)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: strings.actions.retry })).toBeInTheDocument();
  });

  it('keeps loaded cards when the next page fails and retries it', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    let page = 1;
    let fail = true;
    server.use(
      http.post(ANILIST, () => {
        if (page === 1) {
          page = 2;
          return HttpResponse.json(
            anilistPageResponse([frierenRaw], {
              currentPage: 1,
              lastPage: 2,
              hasNextPage: true,
              total: 2,
            }),
          );
        }
        if (fail) return new HttpResponse(null, { status: 503 });
        return HttpResponse.json(
          anilistPageResponse(
            [
              {
                ...frierenRaw,
                id: 5114,
                title: {
                  romaji: 'Hagane no Renkinjutsushi',
                  english: 'Fullmetal Alchemist: Brotherhood',
                  native: null,
                },
              },
            ],
            { currentPage: 2, lastPage: 2, hasNextPage: false, total: 2 },
          ),
        );
      }),
      http.get('https://api.themoviedb.org/3/tv/209867', tvDetail),
      http.get('https://api.themoviedb.org/3/tv/31911', tvDetail),
    );

    renderWithProviders(<AnimeScreen />, {
      platform: createTestPlatform({ tmdbSource: 'builtin' }),
      route: '/anime',
    });

    expect(await screen.findByRole('link', { name: /Frieren/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: strings.actions.loadMore }));

    expect(await screen.findByText(strings.anime.loadMoreFailed)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Frieren/ })).toBeInTheDocument();
    expect(screen.queryByText(strings.anime.errorTitle)).not.toBeInTheDocument();

    fail = false;
    await userEvent.click(screen.getByRole('button', { name: strings.actions.retry }));
    expect(await screen.findByRole('link', { name: /Fullmetal/ })).toBeInTheDocument();
  });

  it('loads the next page', async () => {
    let page = 1;
    server.use(
      http.post(ANILIST, () => {
        const current = page;
        page += 1;
        const media =
          current === 1
            ? [frierenRaw]
            : [
                {
                  ...frierenRaw,
                  id: 5114,
                  title: {
                    romaji: 'Hagane no Renkinjutsushi',
                    english: 'Fullmetal Alchemist: Brotherhood',
                    native: null,
                  },
                },
              ];
        return HttpResponse.json(
          anilistPageResponse(media, {
            currentPage: current,
            lastPage: 2,
            hasNextPage: current === 1,
            total: 2,
          }),
        );
      }),
      http.get('https://api.themoviedb.org/3/tv/209867', tvDetail),
      http.get('https://api.themoviedb.org/3/tv/31911', tvDetail),
    );

    renderWithProviders(<AnimeScreen />, {
      platform: createTestPlatform({ tmdbSource: 'builtin' }),
      route: '/anime',
    });

    await userEvent.click(await screen.findByRole('button', { name: strings.actions.loadMore }));
    expect(await screen.findByRole('link', { name: /Fullmetal/ })).toBeInTheDocument();
  });
});
