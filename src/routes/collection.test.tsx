import { screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { server } from '@/test/msw';
import { createTestPlatform, renderWithProviders } from '@/test/render';
import CollectionPage from './collection';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('CollectionPage', () => {
  it('lists the franchise in release order', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    server.use(
      http.get('https://api.themoviedb.org/3/collection/10', () =>
        HttpResponse.json({
          id: 10,
          name: 'Star Wars Collection',
          overview: 'A galaxy far, far away.',
          poster_path: null,
          backdrop_path: null,
          parts: [
            { id: 12, title: 'The Empire Strikes Back', release_date: '1980-05-21' },
            { id: 11, title: 'A New Hope', release_date: '1977-05-25' },
          ],
        }),
      ),
    );

    renderWithProviders(
      <Routes>
        <Route path="/collection/:id" element={<CollectionPage />} />
      </Routes>,
      {
        platform: createTestPlatform({ tmdbSource: 'builtin' }),
        route: '/collection/10',
      },
    );

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Star Wars Collection' }),
    ).toBeInTheDocument();

    const grid = await screen.findByRole('list', { name: 'Titles' });
    const titles = within(grid)
      .getAllByRole('link')
      .map((link) => link.textContent ?? '');
    expect(titles[0]).toContain('A New Hope');
    expect(titles[1]).toContain('The Empire Strikes Back');
  });
});
