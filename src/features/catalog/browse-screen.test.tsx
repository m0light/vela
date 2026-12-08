import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useProfile } from '@/lib/profile/provider';
import { strings } from '@/lib/strings';
import { server } from '@/test/msw';
import { createTestPlatform, renderWithProviders } from '@/test/render';
import { formatCount } from './browse-labels';
import { BrowseScreen } from './browse-screen';

afterEach(() => {
  vi.unstubAllEnvs();
  window.localStorage.clear();
});

function page(
  results: Record<string, unknown>[],
  totals: { totalPages?: number; totalResults?: number } = {},
): Response {
  return HttpResponse.json({
    page: 1,
    total_pages: totals.totalPages ?? 1,
    total_results: totals.totalResults ?? results.length,
    results,
  });
}

function genreList(): Response {
  return HttpResponse.json({
    genres: [
      { id: 28, name: 'Action' },
      { id: 35, name: 'Comedy' },
      { id: 18, name: 'Drama' },
    ],
  });
}

function ProfileProbe(): React.JSX.Element {
  const { activeProfile } = useProfile();
  return <span>{activeProfile ? 'profile-ready' : 'profile-waiting'}</span>;
}

describe('BrowseScreen', () => {
  it('filters loaded titles by IMDb rating when the layer is configured', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    server.use(
      http.get('https://api.themoviedb.org/3/movie/popular', () =>
        HttpResponse.json({
          page: 1,
          total_pages: 1,
          results: [
            { id: 1, title: 'High Rated' },
            { id: 2, title: 'Low Rated' },
          ],
        }),
      ),
    );

    renderWithProviders(
      <BrowseScreen type="movie" title={strings.nav.movies} description="Test catalog" />,
      {
        platform: createTestPlatform({
          tmdbSource: 'builtin',
          imdbConfigured: true,
          imdbRatings: async () => ({
            'movie:1': { rating: 8.6, votes: 5_000, imdbId: 'tt0000001' },
            'movie:2': { rating: 5.4, votes: 6_000, imdbId: 'tt0000002' },
          }),
        }),
        route: '/?rating=8',
      },
    );

    expect((await screen.findAllByText('High Rated')).length).toBeGreaterThan(0);
    expect(screen.queryByText('Low Rated')).not.toBeInTheDocument();
    expect(await screen.findByLabelText(strings.browse.imdbRating)).toHaveValue('8');
  });

  it('uses a single sort control when the IMDb chart is unavailable', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    server.use(
      http.get('https://api.themoviedb.org/3/movie/popular', () =>
        HttpResponse.json({
          page: 1,
          total_pages: 1,
          results: [{ id: 1, title: 'Fallback title' }],
        }),
      ),
    );

    renderWithProviders(
      <BrowseScreen type="movie" title={strings.nav.movies} description="Test catalog" />,
      { platform: createTestPlatform({ tmdbSource: 'builtin' }) },
    );

    const sort = await screen.findByRole('combobox', { name: strings.browse.sort });
    expect(sort).toHaveValue('popular');
    expect(
      within(sort).getByRole('option', { name: strings.browse.sortLabels.popular }),
    ).toBeInTheDocument();
    expect(
      within(sort).getByRole('option', { name: strings.browse.sortLabels.revenue }),
    ).toBeInTheDocument();
  });

  it('uses the IMDb MovieMeter chart without the official API key', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    server.use(
      http.get('https://api.themoviedb.org/3/movie/popular', () =>
        HttpResponse.json({
          page: 1,
          total_pages: 1,
          results: [{ id: 9, title: 'TMDB Fallback' }],
        }),
      ),
    );

    renderWithProviders(
      <BrowseScreen type="movie" title={strings.nav.movies} description="Test catalog" />,
      {
        platform: createTestPlatform({
          tmdbSource: 'builtin',
          imdbChart: () => ({
            fetchedAt: Date.now(),
            source: 'imdb',
            page: 1,
            hasMore: false,
            items: [
              {
                id: 101,
                mediaType: 'movie',
                title: 'The Shawshank Redemption',
                overview: '',
                posterPath: null,
                backdropPath: null,
                year: '1994',
                voteAverage: 8.7,
                voteCount: 30_000,
                genreIds: [18, 80],
                popularity: 0,
                adult: false,
                imdbRating: 9.3,
                imdbVoteCount: 3_300_000,
                imdbRank: 64,
              },
            ],
          }),
        }),
      },
    );

    expect(await screen.findByText(strings.browse.movieMeter)).toBeInTheDocument();
    expect((await screen.findAllByText('The Shawshank Redemption')).length).toBeGreaterThan(0);
    expect((await screen.findAllByText('#64')).length).toBeGreaterThan(0);
    expect((await screen.findAllByText('9.3')).length).toBeGreaterThan(0);
    expect(screen.queryByText('TMDB Fallback')).not.toBeInTheDocument();

    for (const label of [
      strings.browse.chartSortLabels.ranking,
      strings.browse.chartSortLabels.imdb,
      strings.browse.chartSortLabels.release,
      strings.browse.chartSortLabels.votes,
      strings.browse.chartSortLabels.title,
      strings.browse.chartSortLabels.runtime,
    ]) {
      expect(screen.getByRole('option', { name: label })).toBeInTheDocument();
    }
    expect(screen.getByRole('button', { name: strings.browse.sortAscending })).toBeInTheDocument();
  });

  it('sorts the IMDb chart alphabetically and toggles direction', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    server.use(
      http.get('https://api.themoviedb.org/3/movie/popular', () =>
        HttpResponse.json({ page: 1, total_pages: 1, results: [] }),
      ),
    );

    const chart = (title: string, rank: number) => ({
      id: rank,
      mediaType: 'movie' as const,
      title,
      overview: '',
      posterPath: null,
      backdropPath: null,
      year: '2026',
      voteAverage: 0,
      voteCount: 0,
      genreIds: [],
      popularity: 0,
      adult: false,
      imdbRating: 8,
      imdbVoteCount: 10_000,
      imdbRank: rank,
    });

    const user = userEvent.setup();
    renderWithProviders(
      <BrowseScreen type="movie" title={strings.nav.movies} description="Test catalog" />,
      {
        platform: createTestPlatform({
          tmdbSource: 'builtin',
          imdbChart: () => ({
            fetchedAt: Date.now(),
            source: 'imdb',
            page: 1,
            hasMore: false,
            items: [chart('Zebra', 1), chart('Alpha', 2)],
          }),
        }),
      },
    );

    const grid = await screen.findByRole('list', { name: 'Titles' });
    const titles = (): string[] =>
      within(grid)
        .getAllByRole('link')
        .map((link) => link.textContent ?? '');
    expect(titles()[0]).toContain('Zebra');

    await user.selectOptions(screen.getByRole('combobox', { name: strings.browse.sort }), 'title');

    await waitFor(() => {
      expect(titles()[0]).toContain('Alpha');
    });

    await user.click(screen.getByRole('button', { name: strings.browse.sortAscending }));
    await waitFor(() => {
      expect(titles()[0]).toContain('Zebra');
    });
  });

  it('orders Top rated by IMDb and requests a credible vote floor', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    let discoverUrl = '';
    server.use(
      http.get('https://api.themoviedb.org/3/discover/movie', ({ request }) => {
        discoverUrl = request.url;
        return HttpResponse.json({
          page: 1,
          total_pages: 1,
          results: [
            { id: 1, title: 'Lower IMDb', vote_average: 8.9, vote_count: 5000 },
            { id: 2, title: 'Higher IMDb', vote_average: 8.2, vote_count: 5000 },
          ],
        });
      }),
    );

    renderWithProviders(
      <BrowseScreen type="movie" title={strings.nav.movies} description="Test catalog" />,
      {
        platform: createTestPlatform({
          tmdbSource: 'builtin',
          imdbConfigured: true,
          imdbRatings: async () => ({
            'movie:1': { rating: 7.1, votes: 5_000, imdbId: 'tt0000001' },
            'movie:2': { rating: 9.2, votes: 5_000, imdbId: 'tt0000002' },
          }),
        }),
        route: '/?sort=vote_average.desc',
      },
    );

    const grid = await screen.findByRole('list', { name: 'Titles' });
    expect(discoverUrl).toContain('vote_count.gte=1000');

    await waitFor(() => {
      const titles = within(grid)
        .getAllByRole('link')
        .map((link) => link.textContent ?? '');
      expect(titles[0]).toContain('Higher IMDb');
    });
  });

  it('loads the next page of titles on demand', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    server.use(
      http.get('https://api.themoviedb.org/3/movie/popular', ({ request }) => {
        const pageParam = new URL(request.url).searchParams.get('page') ?? '1';
        return HttpResponse.json(
          pageParam === '2'
            ? { page: 2, total_pages: 2, results: [{ id: 2, title: 'Second Page' }] }
            : { page: 1, total_pages: 2, results: [{ id: 1, title: 'First Page' }] },
        );
      }),
    );
    const user = userEvent.setup();
    renderWithProviders(
      <BrowseScreen type="movie" title={strings.nav.movies} description="Test catalog" />,
      { platform: createTestPlatform({ tmdbSource: 'builtin' }) },
    );

    expect((await screen.findAllByText('First Page')).length).toBeGreaterThan(0);

    await user.click(screen.getByRole('button', { name: strings.actions.loadMore }));

    expect((await screen.findAllByText('Second Page')).length).toBeGreaterThan(0);
  });

  it('sends the refine filters to the catalog instead of filtering the loaded page', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    let discoverUrl = '';
    server.use(
      http.get('https://api.themoviedb.org/3/discover/movie', ({ request }) => {
        discoverUrl = request.url;
        return page([{ id: 1, title: 'Filtered match' }]);
      }),
      http.get('https://api.themoviedb.org/3/genre/movie/list', genreList),
    );

    renderWithProviders(
      <BrowseScreen type="movie" title={strings.nav.movies} description="Test catalog" />,
      {
        platform: createTestPlatform({ tmdbSource: 'builtin' }),
        route:
          '/?genre=28,35&match=all&decade=1990&runtime=90&votes=1000&lang=ja&providers=8&without=27',
      },
    );

    expect((await screen.findAllByText('Filtered match')).length).toBeGreaterThan(0);
    const params = new URL(discoverUrl).searchParams;
    expect(params.get('with_genres')).toBe('28,35');
    expect(params.get('without_genres')).toBe('27');
    expect(params.get('with_runtime.lte')).toBe('90');
    expect(params.get('vote_count.gte')).toBe('1000');
    expect(params.get('with_original_language')).toBe('ja');
    expect(params.get('with_watch_providers')).toBe('8');
    expect(params.get('primary_release_date.gte')).toBe('1990-01-01');
    expect(params.get('primary_release_date.lte')).toBe('1999-12-31');
  });

  it('reports the full result count instead of the loaded page', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    server.use(
      http.get('https://api.themoviedb.org/3/movie/popular', () =>
        page([{ id: 1, title: 'One title' }], { totalResults: 1234 }),
      ),
    );

    renderWithProviders(
      <BrowseScreen type="movie" title={strings.nav.movies} description="Test catalog" />,
      { platform: createTestPlatform({ tmdbSource: 'builtin' }) },
    );

    expect(
      await screen.findByText(`${formatCount(1234)} ${strings.search.resultsCount}`),
    ).toBeInTheDocument();
  });

  it('keeps a series out of the Movies continue shelf', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    server.use(
      http.get('https://api.themoviedb.org/3/movie/popular', () =>
        page([{ id: 1, title: 'A catalogue film' }]),
      ),
    );
    const platform = createTestPlatform({ tmdbSource: 'builtin' });
    await platform.db.progress.upsert({
      profileId: 1,
      mediaType: 'tv',
      tmdbId: 1399,
      season: 1,
      episode: 5,
      positionSeconds: 600,
      durationSeconds: 3600,
    });
    await platform.db.progress.upsert({
      profileId: 1,
      mediaType: 'movie',
      tmdbId: -9001,
      season: 0,
      episode: 0,
      positionSeconds: 120,
      durationSeconds: 600,
    });

    renderWithProviders(
      <BrowseScreen type="movie" title={strings.nav.movies} description="Test catalog" />,
      { platform },
    );

    const resume = await screen.findByRole('link', { name: /The General/ });
    expect(resume).toHaveAttribute('href', '/title/movie/-9001?play=1');
    expect(screen.queryByText('Game of Thrones')).not.toBeInTheDocument();
  });

  it('hides watched titles and marks progress on the remaining cards', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    server.use(
      http.get('https://api.themoviedb.org/3/movie/popular', () =>
        page([
          { id: 1, title: 'Already watched' },
          { id: 2, title: 'Still watching' },
        ]),
      ),
    );
    const platform = createTestPlatform({ tmdbSource: 'builtin' });
    await platform.db.progress.upsert({
      profileId: 1,
      mediaType: 'movie',
      tmdbId: 1,
      season: 0,
      episode: 0,
      positionSeconds: 600,
      durationSeconds: 600,
    });
    await platform.db.progress.upsert({
      profileId: 1,
      mediaType: 'movie',
      tmdbId: 2,
      season: 0,
      episode: 0,
      positionSeconds: 120,
      durationSeconds: 600,
    });

    renderWithProviders(
      <BrowseScreen type="movie" title={strings.nav.movies} description="Test catalog" />,
      { platform, route: '/?hideSeen=1' },
    );

    expect(await screen.findByText('Still watching')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByText('Already watched')).not.toBeInTheDocument();
      expect(
        screen.getAllByRole('progressbar', { name: strings.title.episodeProgress }),
      ).toHaveLength(1);
    });
  });

  it('opens a quick look and saves the title without leaving the grid', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    server.use(
      http.get('https://api.themoviedb.org/3/movie/popular', () =>
        page([{ id: -9001, title: 'The General' }]),
      ),
    );
    const user = userEvent.setup();
    const platform = createTestPlatform({ tmdbSource: 'builtin' });

    renderWithProviders(
      <>
        <ProfileProbe />
        <BrowseScreen type="movie" title={strings.nav.movies} description="Test catalog" />
      </>,
      { platform },
    );

    await screen.findByText('profile-ready');
    const quickLook = await screen.findByRole('button', {
      name: `${strings.actions.quickLook}: The General`,
    });
    await user.click(quickLook);

    const dialog = await screen.findByRole('dialog', { name: 'The General' });
    await user.click(within(dialog).getByRole('button', { name: strings.actions.addToList }));

    await waitFor(async () => {
      expect(await platform.db.library.list(1)).toHaveLength(1);
    });
  });
});
