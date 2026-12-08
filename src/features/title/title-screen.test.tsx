import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { strings } from '@/lib/strings';
import { movie550, providers } from '@/test/fixtures/tmdb';
import { createTestPlatform, renderWithProviders } from '@/test/render';
import { server } from '@/test/msw';
import { TitleScreen } from './title-screen';

afterEach(() => {
  vi.unstubAllEnvs();
});

function renderTitle(path = '/title/movie/550', platform = createTestPlatform()) {
  return renderWithProviders(
    <Routes>
      <Route path="/title/:type/:id" element={<TitleScreen />} />
      <Route path="/" element={<div>Home destination</div>} />
    </Routes>,
    { route: path, platform },
  );
}

describe('TitleScreen', () => {
  it('renders live detail and cast', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    server.use(
      http.get('https://api.themoviedb.org/3/movie/550', () => HttpResponse.json(movie550)),
      http.get('https://api.themoviedb.org/3/movie/550/watch/providers', () =>
        HttpResponse.json(providers),
      ),
    );

    renderTitle();

    expect(await screen.findByRole('heading', { name: 'Fight Club' })).toBeInTheDocument();
    expect(screen.getByText(/ticking-time-bomb/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Edward Norton/ })).toBeInTheDocument();
    expect(screen.getByText('1999')).toBeInTheDocument();
  });

  it('sets a watch status from the title page without playing the title', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    server.use(
      http.get('https://api.themoviedb.org/3/movie/550', () => HttpResponse.json(movie550)),
      http.get('https://api.themoviedb.org/3/movie/550/watch/providers', () =>
        HttpResponse.json(providers),
      ),
    );
    const user = userEvent.setup();
    const platform = createTestPlatform();
    renderTitle('/title/movie/550', platform);

    await user.click(
      await screen.findByRole('button', {
        name: `${strings.library.statuses.add}: Fight Club`,
      }),
    );
    await user.click(
      await screen.findByRole('menuitemradio', { name: strings.library.statuses.watching }),
    );

    expect(await platform.db.library.list(1)).toEqual([
      expect.objectContaining({
        mediaType: 'movie',
        tmdbId: 550,
        status: 'watching',
        statusSource: 'user',
      }),
    ]);
  });

  it('marks a film as watched when its saved position is complete', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    server.use(
      http.get('https://api.themoviedb.org/3/movie/550', () => HttpResponse.json(movie550)),
      http.get('https://api.themoviedb.org/3/movie/550/watch/providers', () =>
        HttpResponse.json(providers),
      ),
    );
    const platform = createTestPlatform();
    await platform.db.progress.upsert({
      profileId: 1,
      mediaType: 'movie',
      tmdbId: 550,
      season: 0,
      episode: 0,
      positionSeconds: 139,
      durationSeconds: 139,
    });

    renderTitle('/title/movie/550', platform);

    await waitFor(async () => {
      expect(await platform.db.library.list(1)).toEqual([
        expect.objectContaining({
          tmdbId: 550,
          status: 'completed',
          statusSource: 'auto',
        }),
      ]);
    });
  });

  it('does not overwrite a dropped film when its progress reaches the end', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    server.use(
      http.get('https://api.themoviedb.org/3/movie/550', () => HttpResponse.json(movie550)),
      http.get('https://api.themoviedb.org/3/movie/550/watch/providers', () =>
        HttpResponse.json(providers),
      ),
    );
    const platform = createTestPlatform();
    await platform.db.library.add({
      profileId: 1,
      mediaType: 'movie',
      tmdbId: 550,
      title: 'Fight Club',
      status: 'dropped',
    });
    await platform.db.progress.upsert({
      profileId: 1,
      mediaType: 'movie',
      tmdbId: 550,
      season: 0,
      episode: 0,
      positionSeconds: 139,
      durationSeconds: 139,
    });

    renderTitle('/title/movie/550', platform);

    expect(await screen.findByRole('heading', { name: 'Fight Club' })).toBeInTheDocument();
    expect(await platform.db.library.list(1)).toEqual([
      expect.objectContaining({ tmdbId: 550, status: 'dropped' }),
    ]);
  });

  it('shows IMDb More like this results when the desktop shell supplies them', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    server.use(
      http.get('https://api.themoviedb.org/3/movie/550', () => HttpResponse.json(movie550)),
      http.get('https://api.themoviedb.org/3/movie/550/watch/providers', () =>
        HttpResponse.json(providers),
      ),
    );
    const platform = createTestPlatform({
      imdbRelated: () => [
        {
          id: 680,
          mediaType: 'movie',
          title: 'Pulp Fiction',
          overview: '',
          posterPath: null,
          backdropPath: null,
          year: '1994',
          voteAverage: 8.5,
          voteCount: 20_000,
          genreIds: [80],
          popularity: 30,
          adult: false,
          imdbId: 'tt0110912',
          imdbRating: 8.9,
          imdbVoteCount: 2_000_000,
        },
      ],
    });

    renderTitle('/title/movie/550', platform);

    expect(await screen.findByRole('heading', { name: 'Fight Club' })).toBeInTheDocument();
    const heading = await screen.findByRole('heading', { name: strings.title.recommended });
    expect(heading).toBeInTheDocument();
    expect(await screen.findByText('Pulp Fiction')).toBeInTheDocument();
  });

  it('opens the official trailer in a sandboxed privacy embed', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    server.use(
      http.get('https://api.themoviedb.org/3/movie/550', () => HttpResponse.json(movie550)),
      http.get('https://api.themoviedb.org/3/movie/550/watch/providers', () =>
        HttpResponse.json(providers),
      ),
    );
    const user = userEvent.setup();
    renderTitle();

    const button = await screen.findByRole('button', { name: strings.title.watchTrailer });
    await user.click(button);

    const frame = await screen.findByTitle(/Trailer/);
    expect(frame).toHaveAttribute(
      'src',
      'https://www.youtube-nocookie.com/embed/official-key?rel=0',
    );
  });

  it('plays the full film in-app through the default server when Play is clicked', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    server.use(
      http.get('https://api.themoviedb.org/3/movie/550', () => HttpResponse.json(movie550)),
      http.get('https://api.themoviedb.org/3/movie/550/watch/providers', () =>
        HttpResponse.json(providers),
      ),
    );
    const user = userEvent.setup();
    renderTitle();

    await user.click(await screen.findByRole('button', { name: /Play on/ }));

    const frame = await screen.findByTitle('Fight Club — Play');
    expect(frame).toHaveAttribute('src', 'https://vidy.st/movie/550?autoplay=true');
    // Players refuse to start inside a sandboxed frame, so the desktop shell
    // owns navigation and popup blocking instead.
    expect(frame).not.toHaveAttribute('sandbox');
    expect(frame).toHaveAttribute('referrerpolicy', 'origin');
  });

  it('opens the player at the saved position for a Resume link', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    server.use(
      http.get('https://api.themoviedb.org/3/movie/550', () => HttpResponse.json(movie550)),
      http.get('https://api.themoviedb.org/3/movie/550/watch/providers', () =>
        HttpResponse.json(providers),
      ),
    );
    const platform = createTestPlatform();
    await platform.db.progress.upsert({
      profileId: 1,
      mediaType: 'movie',
      tmdbId: 550,
      season: 0,
      episode: 0,
      positionSeconds: 120,
      durationSeconds: 600,
    });

    renderTitle('/title/movie/550?play=1', platform);

    // The deep link auto-opens the player, so the hero behind the modal is
    // intentionally hidden from the accessibility tree while the frame loads.
    const hero = await screen.findByRole('button', { name: /Resume on/, hidden: true });
    expect(hero).toHaveTextContent(strings.actions.resume);
    const frame = await screen.findByTitle('Fight Club — Play');
    expect(frame).toHaveAttribute('src', 'https://vidy.st/movie/550?autoplay=true&progress=120');
  });

  it('sends an origin referrer to the embedded player', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    server.use(
      http.get('https://api.themoviedb.org/3/movie/550', () => HttpResponse.json(movie550)),
      http.get('https://api.themoviedb.org/3/movie/550/watch/providers', () =>
        HttpResponse.json(providers),
      ),
    );
    const user = userEvent.setup();
    renderTitle();

    await user.click(await screen.findByRole('button', { name: /Play on/ }));

    const frame = await screen.findByTitle('Fight Club — Play');
    expect(frame).toHaveAttribute('referrerpolicy', 'origin');
  });

  it('opens the in-app player without a duplicate header fullscreen control', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    server.use(
      http.get('https://api.themoviedb.org/3/movie/550', () => HttpResponse.json(movie550)),
      http.get('https://api.themoviedb.org/3/movie/550/watch/providers', () =>
        HttpResponse.json(providers),
      ),
    );
    const user = userEvent.setup();
    renderTitle();

    await user.click(await screen.findByRole('button', { name: /Play on/ }));

    expect(await screen.findByTitle('Fight Club — Play')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: strings.actions.fullscreen }),
    ).not.toBeInTheDocument();
  });

  it('shows a not-found state for an invalid id', () => {
    renderTitle('/title/movie/not-a-number');
    expect(screen.getByRole('heading', { name: strings.title.notFoundTitle })).toBeInTheDocument();
  });

  it('shows a not-found state for an unknown media type', () => {
    renderTitle('/title/book/550');
    expect(screen.getByRole('heading', { name: strings.title.notFoundTitle })).toBeInTheDocument();
  });
});
