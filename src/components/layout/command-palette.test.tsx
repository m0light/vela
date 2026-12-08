import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useUiStore } from '@/lib/stores/ui';
import { strings } from '@/lib/strings';
import { server } from '@/test/msw';
import { createTestPlatform, renderWithProviders } from '@/test/render';
import { CommandPalette } from './command-palette';

afterEach(() => {
  vi.unstubAllEnvs();
  useUiStore.setState({ paletteOpen: false });
});

function openPalette(): void {
  useUiStore.setState({ paletteOpen: true });
}

describe('CommandPalette', () => {
  it('searches live titles when a catalog key is configured', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    server.use(
      http.get('https://api.themoviedb.org/3/search/multi', () =>
        HttpResponse.json({
          page: 1,
          results: [
            { id: 550, media_type: 'movie', title: 'Fight Club', release_date: '1999-10-15' },
          ],
        }),
      ),
    );
    openPalette();
    const user = userEvent.setup();
    renderWithProviders(<CommandPalette />, {
      platform: createTestPlatform({ tmdbSource: 'builtin' }),
    });

    await user.type(screen.getByRole('combobox', { name: strings.palette.placeholder }), 'fight');

    expect(await screen.findByRole('option', { name: /Fight Club/ })).toBeInTheDocument();
  });

  it('opens the full search page when Enter is pressed', async () => {
    openPalette();
    const user = userEvent.setup();
    renderWithProviders(
      <>
        <CommandPalette />
        <Routes>
          <Route path="/search" element={<div>Search results page</div>} />
        </Routes>
      </>,
    );

    await user.type(
      screen.getByRole('combobox', { name: strings.palette.placeholder }),
      'nosferatuu',
    );
    await user.keyboard('{Enter}');

    expect(await screen.findByText('Search results page')).toBeInTheDocument();
  });

  it('jumps to the anime section', async () => {
    openPalette();
    const user = userEvent.setup();
    renderWithProviders(
      <>
        <CommandPalette />
        <Routes>
          <Route path="/anime" element={<div>Anime destination</div>} />
        </Routes>
      </>,
    );

    await user.type(screen.getByRole('combobox', { name: strings.palette.placeholder }), 'anime');
    await user.click(
      await screen.findByRole('option', { name: new RegExp(strings.shortcuts.goAnime) }),
    );
    expect(await screen.findByText('Anime destination')).toBeInTheDocument();
  });

  it('searches the bundled catalog when no key is configured', async () => {
    openPalette();
    const user = userEvent.setup();
    renderWithProviders(<CommandPalette />);

    await user.type(
      screen.getByRole('combobox', { name: strings.palette.placeholder }),
      'nosferatu',
    );

    expect(await screen.findByRole('option', { name: /Nosferatu/ })).toBeInTheDocument();
  });
});
