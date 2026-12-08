import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { strings } from '@/lib/strings';
import { server } from '@/test/msw';
import { createTestPlatform, renderWithProviders } from '@/test/render';
import SearchPage from './search';

function renderSearch(path: string, platform = createTestPlatform()) {
  return renderWithProviders(
    <Routes>
      <Route path="/search" element={<SearchPage />} />
    </Routes>,
    { route: path, platform },
  );
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('SearchPage', () => {
  it('finds bundled titles even with a typo when no key is configured', async () => {
    renderSearch('/search?q=nosferatuu');

    expect(await screen.findByRole('link', { name: /Nosferatu/ })).toBeInTheDocument();
  });

  it('renders live matches from the catalog when a key is configured', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    server.use(
      http.get('https://api.themoviedb.org/3/search/multi', () =>
        HttpResponse.json({
          page: 1,
          results: [{ id: 550, media_type: 'movie', title: 'Fight Club' }],
        }),
      ),
    );

    renderSearch('/search?q=flight club', createTestPlatform({ tmdbSource: 'builtin' }));

    expect(await screen.findByRole('link', { name: /Fight Club/ })).toBeInTheDocument();
  });

  it('loads more live results on demand', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    server.use(
      http.get('https://api.themoviedb.org/3/search/multi', ({ request }) => {
        const page = new URL(request.url).searchParams.get('page') ?? '1';
        return HttpResponse.json(
          page === '2'
            ? {
                page: 2,
                total_pages: 2,
                results: [{ id: 807, media_type: 'movie', title: 'Se7en' }],
              }
            : {
                page: 1,
                total_pages: 2,
                results: [{ id: 550, media_type: 'movie', title: 'Fight Club' }],
              },
        );
      }),
    );
    const user = userEvent.setup();

    renderSearch('/search?q=fight', createTestPlatform({ tmdbSource: 'builtin' }));

    expect(await screen.findByRole('link', { name: /Fight Club/ })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: strings.actions.loadMore }));

    expect(await screen.findByRole('link', { name: /Se7en/ })).toBeInTheDocument();
  });

  it('adds IMDb matches when TMDB search returns nothing', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    server.use(
      http.get('https://api.themoviedb.org/3/search/multi', () =>
        HttpResponse.json({ page: 1, total_pages: 1, results: [] }),
      ),
    );

    renderSearch(
      '/search?q=overflow',
      createTestPlatform({
        tmdbSource: 'builtin',
        imdbSearch: () => [
          {
            id: 95897,
            mediaType: 'tv',
            title: 'Overflow',
            overview: '',
            posterPath: null,
            backdropPath: null,
            year: '2020',
            voteAverage: 7.4,
            voteCount: 104,
            genreIds: [16],
            popularity: 0.2,
            adult: true,
          },
        ],
      }),
    );

    expect(await screen.findByRole('link', { name: /Overflow/ })).toBeInTheDocument();
  });

  it('prompts for a query when none is supplied', () => {
    renderSearch('/search');

    expect(
      screen.getByRole('heading', { name: strings.search.title, level: 1 }),
    ).toBeInTheDocument();
    expect(screen.getByText(strings.search.noQuery)).toBeInTheDocument();
  });
});
