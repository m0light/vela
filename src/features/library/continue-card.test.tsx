import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { strings } from '@/lib/strings';
import { movie550 } from '@/test/fixtures/tmdb';
import { server } from '@/test/msw';
import { renderWithProviders } from '@/test/render';
import { ContinueRow } from './continue-card';
import type { ProgressRow } from '@/lib/db/types';

afterEach(() => {
  vi.unstubAllEnvs();
});

const row: ProgressRow = {
  profileId: 1,
  mediaType: 'movie',
  tmdbId: 550,
  season: 0,
  episode: 0,
  positionSeconds: 300,
  durationSeconds: 600,
  updatedAt: '2026-12-09T00:00:00.000Z',
};

describe('ContinueRow', () => {
  it('resumes the title and removes the saved progress', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    server.use(
      http.get('https://api.themoviedb.org/3/movie/550', () => HttpResponse.json(movie550)),
    );
    const onRemove = vi.fn();
    renderWithProviders(
      <ContinueRow row={row} rows={[row]} onRemove={onRemove} removing={false} />,
    );

    expect(await screen.findByRole('link', { name: /Fight Club/ })).toHaveAttribute(
      'href',
      '/title/movie/550?play=1',
    );
    expect(
      screen.getByRole('progressbar', { name: strings.title.episodeProgress }),
    ).toHaveAttribute('aria-valuenow', '50');

    await userEvent.click(
      screen.getByRole('button', { name: `${strings.library.removeProgress}: Fight Club` }),
    );
    expect(onRemove).toHaveBeenCalledWith([row]);
  });

  it('falls back to initials when the title has no artwork', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    server.use(
      http.get('https://api.themoviedb.org/3/movie/550', () =>
        HttpResponse.json({ ...movie550, backdrop_path: null, poster_path: null }),
      ),
    );
    renderWithProviders(
      <ContinueRow row={row} rows={[row]} onRemove={() => undefined} removing={false} />,
    );

    expect(await screen.findByRole('link', { name: /Fight Club/ })).toBeInTheDocument();
    expect(screen.getByText('FC')).toBeInTheDocument();
  });
});
