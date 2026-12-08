import { screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { strings } from '@/lib/strings';
import { server } from '@/test/msw';
import { renderWithProviders } from '@/test/render';
import { TitleScreen } from './title-screen';

describe('sample titles', () => {
  it('renders bundled detail locally without calling TMDB', async () => {
    let requested = false;
    server.use(
      http.get('https://api.themoviedb.org/3/movie/-9001', () => {
        requested = true;
        return HttpResponse.error();
      }),
    );

    renderWithProviders(
      <Routes>
        <Route path="/title/:type/:id" element={<TitleScreen />} />
      </Routes>,
      { route: '/title/movie/-9001' },
    );

    expect(await screen.findByRole('heading', { name: 'The General' })).toBeInTheDocument();
    expect(screen.getByText(strings.title.sampleNotice)).toBeInTheDocument();
    expect(screen.queryByText(strings.title.whereToWatch)).toBeNull();
    await waitFor(() => expect(requested).toBe(false));
  });
});
