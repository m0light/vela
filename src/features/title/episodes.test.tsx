import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { strings } from '@/lib/strings';
import { show1399 } from '@/test/fixtures/tmdb';
import { server } from '@/test/msw';
import { createTestPlatform, renderWithProviders } from '@/test/render';
import { TitleScreen } from './title-screen';

afterEach(() => {
  vi.unstubAllEnvs();
});

const showWithSpecials = {
  ...show1399,
  seasons: [
    { id: 1, season_number: 0, name: 'Specials', episode_count: 2 },
    { id: 2, season_number: 1, name: 'Season 1', episode_count: 1 },
  ],
};

const showTwoEpisodes = {
  ...show1399,
  seasons: [{ id: 2, season_number: 1, name: 'Season 1', episode_count: 2 }],
};

const episodes = {
  id: 2,
  season_number: 1,
  episodes: [
    {
      id: 101,
      season_number: 1,
      episode_number: 1,
      name: 'Winter Is Coming',
      overview: 'The North remembers.',
      air_date: '2011-04-17',
      runtime: 62,
      still_path: null,
      vote_average: 8.1,
    },
  ],
};

const twoEpisodes = {
  ...episodes,
  episodes: [
    ...episodes.episodes,
    {
      id: 102,
      season_number: 1,
      episode_number: 2,
      name: 'The Kingsroad',
      overview: 'The road south is longer than it looks.',
      air_date: '2011-04-24',
      runtime: 55,
      still_path: null,
      vote_average: 8.2,
    },
  ],
};

const specials = {
  id: 0,
  season_number: 0,
  episodes: [
    {
      id: 901,
      season_number: 0,
      episode_number: 1,
      name: 'Behind the Wall',
      overview: 'A making-of special.',
      air_date: '2011-04-17',
      runtime: 30,
      still_path: null,
      vote_average: 7.2,
    },
  ],
};

const manyEpisodes = {
  ...episodes,
  episodes: Array.from({ length: 13 }, (_, index) => ({
    ...episodes.episodes[0],
    id: 200 + index,
    episode_number: index + 1,
    name: `Episode ${index + 1}`,
    overview: `The story continues in part ${index + 1}.`,
  })),
};

const showLongSeason = {
  ...show1399,
  seasons: [{ id: 2, season_number: 1, name: 'Season 1', episode_count: 13 }],
};

describe('episode browsing', () => {
  it('pages a long season instead of rendering every episode at once', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    server.use(
      http.get('https://api.themoviedb.org/3/tv/1399', () => HttpResponse.json(showLongSeason)),
      http.get('https://api.themoviedb.org/3/tv/1399/season/1', () =>
        HttpResponse.json(manyEpisodes),
      ),
      http.get('https://api.themoviedb.org/3/tv/1399/watch/providers', () =>
        HttpResponse.json({ results: {} }),
      ),
    );
    const user = userEvent.setup();

    renderWithProviders(
      <Routes>
        <Route path="/title/:type/:id" element={<TitleScreen />} />
      </Routes>,
      { route: '/title/tv/1399' },
    );

    expect(await screen.findByText('Episode 1')).toBeInTheDocument();
    expect(screen.getByText('Episodes 1–12 of 13')).toBeInTheDocument();
    expect(screen.getByText('Page 1 of 2')).toBeInTheDocument();
    expect(screen.queryByText('Episode 13')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: strings.title.nextPage }));

    expect(await screen.findByText('Episode 13')).toBeInTheDocument();
    expect(screen.getByText('Episodes 13–13 of 13')).toBeInTheDocument();
    expect(screen.getByText('Page 2 of 2')).toBeInTheDocument();
    expect(screen.queryByText('Episode 1')).not.toBeInTheDocument();
  });

  it('filters episodes by search and can hide watched ones', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    server.use(
      http.get('https://api.themoviedb.org/3/tv/1399', () => HttpResponse.json(showTwoEpisodes)),
      http.get('https://api.themoviedb.org/3/tv/1399/season/1', () =>
        HttpResponse.json(twoEpisodes),
      ),
      http.get('https://api.themoviedb.org/3/tv/1399/watch/providers', () =>
        HttpResponse.json({ results: {} }),
      ),
    );
    const user = userEvent.setup();

    renderWithProviders(
      <Routes>
        <Route path="/title/:type/:id" element={<TitleScreen />} />
      </Routes>,
      { route: '/title/tv/1399' },
    );

    const search = await screen.findByRole('searchbox', { name: strings.title.searchEpisodes });
    await user.type(search, 'kingsroad');

    await waitFor(() => {
      expect(screen.queryByText('Winter Is Coming')).not.toBeInTheDocument();
    });
    expect(screen.getByText('The Kingsroad')).toBeInTheDocument();

    await user.clear(search);
    expect(await screen.findByText('Winter Is Coming')).toBeInTheDocument();

    await user.click(screen.getAllByRole('button', { name: strings.actions.markWatched })[0]!);
    await user.click(screen.getByRole('button', { name: strings.title.hideWatched }));

    expect(screen.queryByText('Winter Is Coming')).not.toBeInTheDocument();
    expect(screen.getByText('The Kingsroad')).toBeInTheDocument();
  });
});

describe('episode playback', () => {
  it('plays a chosen episode and uses the first real season for the hero', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    server.use(
      http.get('https://api.themoviedb.org/3/tv/1399', () => HttpResponse.json(showWithSpecials)),
      http.get('https://api.themoviedb.org/3/tv/1399/season/1', () => HttpResponse.json(episodes)),
      http.get('https://api.themoviedb.org/3/tv/1399/watch/providers', () =>
        HttpResponse.json({ results: {} }),
      ),
    );
    const user = userEvent.setup();
    renderWithProviders(
      <Routes>
        <Route path="/title/:type/:id" element={<TitleScreen />} />
      </Routes>,
      { route: '/title/tv/1399' },
    );

    expect(await screen.findByRole('heading', { name: 'Game of Thrones' })).toBeInTheDocument();
    expect(await screen.findByText('Winter Is Coming')).toBeInTheDocument();

    const episodePlay = screen.getAllByRole('button', { name: strings.actions.play })[0];
    expect(episodePlay).toBeDefined();
    await user.click(episodePlay!);

    const frame = await screen.findByTitle('1. Winter Is Coming — Play');
    expect(frame).toHaveAttribute('src', 'https://vidy.st/tv/1399/1/1?autoplay=true');
  });

  it('uses the latest unfinished episode for the hero Play button', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    server.use(
      http.get('https://api.themoviedb.org/3/tv/1399', () => HttpResponse.json(showWithSpecials)),
      http.get('https://api.themoviedb.org/3/tv/1399/season/1', () =>
        HttpResponse.json(twoEpisodes),
      ),
      http.get('https://api.themoviedb.org/3/tv/1399/watch/providers', () =>
        HttpResponse.json({ results: {} }),
      ),
    );
    const platform = createTestPlatform();
    await platform.db.progress.upsert({
      profileId: 1,
      mediaType: 'tv',
      tmdbId: 1399,
      season: 1,
      episode: 2,
      positionSeconds: 600,
      durationSeconds: 3000,
    });
    const user = userEvent.setup();

    renderWithProviders(
      <Routes>
        <Route path="/title/:type/:id" element={<TitleScreen />} />
      </Routes>,
      { route: '/title/tv/1399', platform },
    );

    expect(await screen.findByText('The Kingsroad')).toBeInTheDocument();
    const hero = screen.getByRole('button', { name: /Resume on/ });
    expect(hero).toHaveTextContent(strings.actions.resume);
    await user.click(hero);

    const frame = await screen.findByTitle('2. The Kingsroad — Play');
    expect(frame).toHaveAttribute('src', 'https://vidy.st/tv/1399/1/2?autoplay=true&progress=600');
  });

  it('offers the next episode after the latest one is finished', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    server.use(
      http.get('https://api.themoviedb.org/3/tv/1399', () => HttpResponse.json(showTwoEpisodes)),
      http.get('https://api.themoviedb.org/3/tv/1399/season/1', () =>
        HttpResponse.json(twoEpisodes),
      ),
      http.get('https://api.themoviedb.org/3/tv/1399/watch/providers', () =>
        HttpResponse.json({ results: {} }),
      ),
    );
    const platform = createTestPlatform();
    await platform.db.progress.upsert({
      profileId: 1,
      mediaType: 'tv',
      tmdbId: 1399,
      season: 1,
      episode: 1,
      positionSeconds: 3720,
      durationSeconds: 3720,
    });
    const user = userEvent.setup();

    renderWithProviders(
      <Routes>
        <Route path="/title/:type/:id" element={<TitleScreen />} />
      </Routes>,
      { route: '/title/tv/1399', platform },
    );

    expect(await screen.findByText('The Kingsroad')).toBeInTheDocument();
    const hero = screen.getByRole('button', { name: /Play on/ });
    expect(hero).toHaveTextContent(strings.actions.play);
    await user.click(hero);

    const frame = await screen.findByTitle('2. The Kingsroad — Play');
    expect(frame).toHaveAttribute('src', 'https://vidy.st/tv/1399/1/2?autoplay=true');
  });

  it('finishes an ended series once every numbered episode is watched', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    server.use(
      http.get('https://api.themoviedb.org/3/tv/1399', () => HttpResponse.json(showTwoEpisodes)),
      http.get('https://api.themoviedb.org/3/tv/1399/season/1', () =>
        HttpResponse.json(twoEpisodes),
      ),
      http.get('https://api.themoviedb.org/3/tv/1399/watch/providers', () =>
        HttpResponse.json({ results: {} }),
      ),
    );
    const platform = createTestPlatform();
    for (const episode of [1, 2]) {
      await platform.db.progress.upsert({
        profileId: 1,
        mediaType: 'tv',
        tmdbId: 1399,
        season: 1,
        episode,
        positionSeconds: 3600,
        durationSeconds: 3600,
      });
    }

    renderWithProviders(
      <Routes>
        <Route path="/title/:type/:id" element={<TitleScreen />} />
      </Routes>,
      { route: '/title/tv/1399', platform },
    );

    expect(await screen.findByRole('heading', { name: 'Game of Thrones' })).toBeInTheDocument();
    await waitFor(async () => {
      expect(await platform.db.library.list(1)).toEqual([
        expect.objectContaining({
          mediaType: 'tv',
          tmdbId: 1399,
          status: 'completed',
          statusSource: 'auto',
        }),
      ]);
    });
  });

  it('marks episodes watched and counts them for the show', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    server.use(
      http.get('https://api.themoviedb.org/3/tv/1399', () => HttpResponse.json(showWithSpecials)),
      http.get('https://api.themoviedb.org/3/tv/1399/season/1', () => HttpResponse.json(episodes)),
      http.get('https://api.themoviedb.org/3/tv/1399/watch/providers', () =>
        HttpResponse.json({ results: {} }),
      ),
    );
    const platform = createTestPlatform();
    const user = userEvent.setup();

    renderWithProviders(
      <Routes>
        <Route path="/title/:type/:id" element={<TitleScreen />} />
      </Routes>,
      { route: '/title/tv/1399', platform },
    );

    await user.click(await screen.findByRole('button', { name: strings.actions.markWatched }));

    expect(
      await screen.findByRole('button', { name: strings.actions.markUnwatched }),
    ).toBeInTheDocument();
    expect(screen.getByText('1 of 1 episodes watched')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Season 1/ })).toHaveTextContent('1/1');
    expect(await platform.db.progress.list(1)).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: strings.actions.markUnwatched }));

    expect(
      await screen.findByRole('button', { name: strings.actions.markWatched }),
    ).toBeInTheDocument();
    expect(await platform.db.progress.list(1)).toHaveLength(0);
  });

  it('marks finished episodes in the player episode drawer', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    server.use(
      http.get('https://api.themoviedb.org/3/tv/1399', () => HttpResponse.json(showTwoEpisodes)),
      http.get('https://api.themoviedb.org/3/tv/1399/season/1', () =>
        HttpResponse.json(twoEpisodes),
      ),
      http.get('https://api.themoviedb.org/3/tv/1399/watch/providers', () =>
        HttpResponse.json({ results: {} }),
      ),
    );
    const platform = createTestPlatform();
    await platform.db.progress.upsert({
      profileId: 1,
      mediaType: 'tv',
      tmdbId: 1399,
      season: 1,
      episode: 1,
      positionSeconds: 3720,
      durationSeconds: 3720,
    });
    const user = userEvent.setup();

    renderWithProviders(
      <Routes>
        <Route path="/title/:type/:id" element={<TitleScreen />} />
      </Routes>,
      { route: '/title/tv/1399', platform },
    );

    await user.click(await screen.findByRole('button', { name: /Play on/ }));
    await user.click(await screen.findByRole('button', { name: strings.title.episodes }));

    const panel = await screen.findByRole('complementary', { name: strings.title.episodes });
    expect(within(panel).getByText(strings.title.watched)).toBeInTheDocument();
  });

  it('resumes the requested episode from a library deep link', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    server.use(
      http.get('https://api.themoviedb.org/3/tv/1399', () => HttpResponse.json(showWithSpecials)),
      http.get('https://api.themoviedb.org/3/tv/1399/season/1', () => HttpResponse.json(episodes)),
      http.get('https://api.themoviedb.org/3/tv/1399/watch/providers', () =>
        HttpResponse.json({ results: {} }),
      ),
    );
    const platform = createTestPlatform();
    await platform.db.progress.upsert({
      profileId: 1,
      mediaType: 'tv',
      tmdbId: 1399,
      season: 1,
      episode: 1,
      positionSeconds: 300,
      durationSeconds: 3000,
    });

    renderWithProviders(
      <Routes>
        <Route path="/title/:type/:id" element={<TitleScreen />} />
      </Routes>,
      { route: '/title/tv/1399?season=1&episode=1', platform },
    );

    const frame = await screen.findByTitle('1. Winter Is Coming — Play');
    expect(frame).toHaveAttribute('src', 'https://vidy.st/tv/1399/1/1?autoplay=true&progress=300');
  });

  it('switches seasons from inside the player drawer', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    server.use(
      http.get('https://api.themoviedb.org/3/tv/1399', () => HttpResponse.json(showWithSpecials)),
      http.get('https://api.themoviedb.org/3/tv/1399/season/1', () => HttpResponse.json(episodes)),
      http.get('https://api.themoviedb.org/3/tv/1399/season/0', () => HttpResponse.json(specials)),
      http.get('https://api.themoviedb.org/3/tv/1399/watch/providers', () =>
        HttpResponse.json({ results: {} }),
      ),
    );
    const user = userEvent.setup();
    renderWithProviders(
      <Routes>
        <Route path="/title/:type/:id" element={<TitleScreen />} />
      </Routes>,
      { route: '/title/tv/1399' },
    );

    expect(await screen.findByText('Winter Is Coming')).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: strings.actions.play })[0]!);
    await user.click(await screen.findByRole('button', { name: strings.title.episodes }));

    const seasonSelect = await screen.findByLabelText(strings.title.seasonSelect);
    expect(seasonSelect).toBeInTheDocument();
    await user.selectOptions(seasonSelect, '0');

    expect(await screen.findByText('1. Behind the Wall')).toBeInTheDocument();
  });
});
