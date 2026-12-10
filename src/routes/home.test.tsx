import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { strings } from '@/lib/strings';
import { anilistPageResponse, frierenRaw } from '@/test/fixtures/anilist';
import { movie550 } from '@/test/fixtures/tmdb';
import { server } from '@/test/msw';
import { createTestPlatform, renderWithProviders } from '@/test/render';
import HomePage from './home';
import type { ProgressRow } from '@/lib/db/types';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function stubLargeViewport(): void {
  vi.stubGlobal('matchMedia', (query: string): MediaQueryList => ({
    matches: query === '(min-width: 1024px)',
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  }));
}

function page(results: unknown[]): Response {
  return HttpResponse.json({
    page: 1,
    total_pages: 1,
    total_results: results.length,
    results,
  });
}

function movie(id: number, title: string): Record<string, unknown> {
  return {
    id,
    media_type: 'movie',
    title,
    overview: '',
    poster_path: null,
    backdrop_path: null,
    release_date: '1999-10-15',
    vote_average: 8,
    vote_count: 100,
    genre_ids: [18],
    popularity: 10,
    adult: false,
  };
}

function show(id: number, name: string): Record<string, unknown> {
  return {
    id,
    media_type: 'tv',
    name,
    overview: '',
    poster_path: null,
    backdrop_path: null,
    first_air_date: '2011-04-17',
    vote_average: 8,
    vote_count: 100,
    genre_ids: [18],
    popularity: 10,
    adult: false,
  };
}

function catalogHandlers(): void {
  server.use(
    http.get('https://api.themoviedb.org/3/trending/all/week', () =>
      page([movie(550, 'Fight Club'), show(1399, 'Game of Thrones'), movie(680, 'Pulp Fiction')]),
    ),
    http.get('https://api.themoviedb.org/3/movie/popular', () =>
      page([movie(603, 'The Matrix'), movie(604, 'The Matrix Reloaded')]),
    ),
    http.get('https://api.themoviedb.org/3/tv/popular', () => page([show(1396, 'Breaking Bad')])),
    http.get('https://api.themoviedb.org/3/movie/top_rated', () =>
      page([movie(238, 'The Godfather')]),
    ),
    http.get('https://api.themoviedb.org/3/genre/movie/list', () =>
      HttpResponse.json({ genres: [{ id: 18, name: 'Drama' }] }),
    ),
    http.get('https://api.themoviedb.org/3/movie/550', () => HttpResponse.json(movie550)),
  );
}

describe('HomePage', () => {
  it('resumes before discovery and keeps the hero out of the rails', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    catalogHandlers();
    const platform = createTestPlatform({ tmdbSource: 'builtin' });
    await platform.db.progress.upsert({
      profileId: 1,
      mediaType: 'movie',
      tmdbId: -9001,
      season: 0,
      episode: 0,
      positionSeconds: 120,
      durationSeconds: 600,
    });
    await platform.db.progress.upsert({
      profileId: 1,
      mediaType: 'movie',
      tmdbId: -9002,
      season: 0,
      episode: 0,
      positionSeconds: 590,
      durationSeconds: 600,
    });

    renderWithProviders(<HomePage />, { platform });

    expect(
      await screen.findByRole('heading', { level: 1, name: strings.nav.home }),
    ).toBeInTheDocument();
    const continueHeading = await screen.findByRole('heading', {
      level: 2,
      name: strings.home.continueWatching,
    });
    const hero = await screen.findByRole('region', { name: strings.home.featured });
    expect(
      hero.compareDocumentPosition(continueHeading) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    const resume = await screen.findByRole('link', { name: /The General/ });
    expect(resume).toHaveAttribute('href', '/title/movie/-9001?play=1');
    expect(screen.queryByText('Nosferatu')).toBeNull();

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Fight Club' }),
    ).toBeInTheDocument();
    // The hero's five slides are removed from the Trending rail below.
    expect(screen.queryByRole('heading', { level: 2, name: strings.home.trending })).toBeNull();
    expect(
      screen.getByRole('heading', { level: 2, name: strings.home.popularMovies }),
    ).toBeInTheDocument();
  });

  it('runs the hero up under the app header', async () => {
    catalogHandlers();
    renderWithProviders(<HomePage />);

    const page = await screen.findByRole('region', { name: strings.nav.home });
    expect(page).toHaveClass('-mt-topbar');
  });

  it('puts continue watching beside the hero on large screens', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    catalogHandlers();
    stubLargeViewport();
    const platform = createTestPlatform({ tmdbSource: 'builtin' });
    await platform.db.progress.upsert({
      profileId: 1,
      mediaType: 'movie',
      tmdbId: -9001,
      season: 0,
      episode: 0,
      positionSeconds: 120,
      durationSeconds: 600,
    });

    renderWithProviders(<HomePage />, { platform });

    const heading = await screen.findByRole('heading', {
      level: 2,
      name: strings.home.continueWatching,
    });
    const panel = heading.closest('[data-home-continue="panel"]');
    expect(panel).not.toBeNull();
    expect(
      await within(panel as HTMLElement).findByRole('link', { name: /The General/ }),
    ).toBeInTheDocument();
  });

  it('reserves the continue panel while saved progress loads', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    catalogHandlers();
    stubLargeViewport();
    const platform = createTestPlatform({ tmdbSource: 'builtin' });
    let resolveProgress: (rows: ProgressRow[]) => void = () => undefined;
    vi.spyOn(platform.db.progress, 'list').mockImplementation(
      () =>
        new Promise<ProgressRow[]>((resolve) => {
          resolveProgress = resolve;
        }),
    );

    renderWithProviders(<HomePage />, { platform });

    const heading = await screen.findByRole('heading', {
      level: 2,
      name: strings.home.continueWatching,
    });
    const panel = heading.closest('[data-home-continue="panel"]');
    expect(panel).not.toBeNull();
    expect(panel).toHaveAttribute('aria-busy', 'true');
    expect(within(panel as HTMLElement).getByRole('status')).toHaveTextContent(
      strings.states.loading,
    );

    await act(async () => {
      resolveProgress([
        {
          profileId: 1,
          mediaType: 'movie',
          tmdbId: -9001,
          season: 0,
          episode: 0,
          positionSeconds: 120,
          durationSeconds: 600,
          updatedAt: '2026-12-09T00:00:00.000Z',
        },
      ]);
    });

    expect(
      await within(panel as HTMLElement).findByRole('link', { name: /The General/ }),
    ).toBeInTheDocument();
    expect(panel).not.toHaveAttribute('aria-busy');
  });

  it('lets the hero take the full width when nothing is in progress', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    catalogHandlers();
    stubLargeViewport();

    renderWithProviders(<HomePage />, { platform: createTestPlatform({ tmdbSource: 'builtin' }) });

    await screen.findByRole('heading', { level: 2, name: strings.home.popularMovies });
    await waitFor(() =>
      expect(
        screen.queryByRole('heading', { level: 2, name: strings.home.continueWatching }),
      ).toBeNull(),
    );
    expect(document.querySelector('[data-home-continue="panel"]')).toBeNull();
  });

  it('pauses the carousel and saves the hero title to My List', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    catalogHandlers();
    const user = userEvent.setup();
    const platform = createTestPlatform({ tmdbSource: 'builtin' });

    renderWithProviders(<HomePage />, { platform });

    const hero = await screen.findByRole('region', { name: strings.home.featured });
    const pause = await within(hero).findByRole('button', { name: strings.home.pauseSlideshow });
    await user.click(pause);
    expect(
      within(hero).getByRole('button', { name: strings.home.playSlideshow }),
    ).toBeInTheDocument();

    await user.click(
      within(hero).getByRole('button', { name: new RegExp(strings.actions.addToList) }),
    );
    expect(
      await within(hero).findByRole('button', {
        name: new RegExp(strings.actions.removeFromList),
      }),
    ).toBeInTheDocument();
    expect(await platform.db.library.list(1)).toHaveLength(1);
  });

  it('does not repeat a catalog title in a second strip above the rails', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    catalogHandlers();
    const platform = createTestPlatform({ tmdbSource: 'builtin' });

    renderWithProviders(<HomePage />, { platform });

    await screen.findByRole('heading', { level: 2, name: strings.home.popularMovies });
    expect(screen.getAllByText('The Matrix')).toHaveLength(1);
  });

  it('builds a personal rail from a liked title', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    catalogHandlers();
    const platform = createTestPlatform({ tmdbSource: 'builtin' });
    await platform.db.ratings.set({ profileId: 1, mediaType: 'movie', tmdbId: 550, value: 1 });
    await platform.db.progress.upsert({
      profileId: 1,
      mediaType: 'movie',
      tmdbId: 550,
      season: 0,
      episode: 0,
      positionSeconds: 120,
      durationSeconds: 600,
    });

    renderWithProviders(<HomePage />, { platform });

    const personalHeading = await screen.findByRole('heading', {
      level: 2,
      name: `${strings.home.becauseYouLiked} Fight Club`,
    });
    const continueHeading = await screen.findByRole('heading', {
      level: 2,
      name: strings.home.continueWatching,
    });
    // Continue takes the first band under the hero; the personal rail follows.
    expect(
      continueHeading.compareDocumentPosition(personalHeading) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(await screen.findByText('Se7en')).toBeInTheDocument();
  });

  it('shows a Popular anime rail when a key is configured', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    catalogHandlers();
    server.use(
      http.post('https://graphql.anilist.co', () =>
        HttpResponse.json(anilistPageResponse([frierenRaw])),
      ),
      http.get('https://api.themoviedb.org/3/tv/209867', () =>
        HttpResponse.json({ id: 209867, name: 'Frieren', first_air_date: '2023-09-29' }),
      ),
    );

    renderWithProviders(<HomePage />, {
      platform: createTestPlatform({ tmdbSource: 'builtin' }),
    });

    expect(
      await screen.findByRole('heading', { level: 2, name: strings.home.popularAnime }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Frieren/ })).toHaveAttribute(
      'href',
      '/title/tv/209867',
    );
  });

  it('hides the anime rail without a TMDB key', async () => {
    catalogHandlers();
    renderWithProviders(<HomePage />, {
      platform: createTestPlatform({ tmdbSource: 'none' }),
    });

    await screen.findByRole('heading', { level: 1, name: strings.nav.home });
    expect(screen.queryByRole('heading', { level: 2, name: strings.home.popularAnime })).toBeNull();
  });

  it('keeps Home healthy when AniList is unavailable', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    catalogHandlers();
    server.use(
      http.post('https://graphql.anilist.co', () => new HttpResponse(null, { status: 503 })),
    );

    renderWithProviders(<HomePage />, {
      platform: createTestPlatform({ tmdbSource: 'builtin' }),
    });

    expect(
      await screen.findByRole('heading', { level: 1, name: strings.nav.home }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { level: 2, name: strings.home.popularMovies }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 2, name: strings.home.popularAnime })).toBeNull();
  });
});
