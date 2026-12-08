import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { strings } from '@/lib/strings';
import { show1399 } from '@/test/fixtures/tmdb';
import { server } from '@/test/msw';
import { createTestPlatform, renderWithProviders } from '@/test/render';
import LibraryPage from './library';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('LibraryPage', () => {
  it('shows in-progress titles with a resume action from ?tab=continue', async () => {
    const platform = createTestPlatform();
    await platform.db.progress.upsert({
      profileId: 1,
      mediaType: 'movie',
      tmdbId: -9001,
      season: 0,
      episode: 0,
      positionSeconds: 120,
      durationSeconds: 600,
    });

    renderWithProviders(<LibraryPage />, {
      platform,
      route: '/library?tab=continue',
    });

    expect(await screen.findByRole('heading', { name: strings.library.title })).toBeInTheDocument();
    expect(await screen.findByText('The General')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: strings.library.resume })).toBeInTheDocument();
  });

  it('removes a title from Continue', async () => {
    const user = userEvent.setup();
    const platform = createTestPlatform();
    await platform.db.progress.upsert({
      profileId: 1,
      mediaType: 'movie',
      tmdbId: -9001,
      season: 0,
      episode: 0,
      positionSeconds: 120,
      durationSeconds: 600,
    });

    renderWithProviders(<LibraryPage />, {
      platform,
      route: '/library?tab=continue',
    });

    await user.click(await screen.findByRole('button', { name: strings.library.removeProgress }));

    expect(await screen.findByText(strings.library.emptyContinueTitle)).toBeInTheDocument();
  });

  it('shelves a library title when it is removed from Continue, keeping progress', async () => {
    const user = userEvent.setup();
    const platform = createTestPlatform();
    await platform.db.library.add({
      profileId: 1,
      mediaType: 'movie',
      tmdbId: -9001,
      title: 'The General',
      status: 'watching',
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

    renderWithProviders(<LibraryPage />, {
      platform,
      route: '/library?tab=continue',
    });

    await user.click(await screen.findByRole('button', { name: strings.library.removeProgress }));

    expect(await screen.findByText(strings.library.emptyContinueTitle)).toBeInTheDocument();
    await waitFor(async () => {
      expect(await platform.db.library.list(1)).toEqual([
        expect.objectContaining({ tmdbId: -9001, status: 'planned' }),
      ]);
    });
    expect(await platform.db.progress.list(1)).toEqual([
      expect.objectContaining({ tmdbId: -9001, positionSeconds: 120 }),
    ]);
  });

  it('groups several episodes of one show into a single Continue entry', async () => {
    const platform = createTestPlatform();
    await platform.db.progress.upsert({
      profileId: 1,
      mediaType: 'tv',
      tmdbId: -9007,
      season: 1,
      episode: 1,
      positionSeconds: 120,
      durationSeconds: 600,
    });
    await platform.db.progress.upsert({
      profileId: 1,
      mediaType: 'tv',
      tmdbId: -9007,
      season: 1,
      episode: 2,
      positionSeconds: 180,
      durationSeconds: 600,
    });

    renderWithProviders(<LibraryPage />, {
      platform,
      route: '/library?tab=continue',
    });

    expect(await screen.findByText('The Adventures of Sherlock Holmes')).toBeInTheDocument();
    expect(
      screen.getByRole('tab', { name: `${strings.library.tabs.continue} 1` }),
    ).toBeInTheDocument();
    expect(screen.getAllByText('The Adventures of Sherlock Holmes')).toHaveLength(1);
  });

  it('offers the next episode after the latest one is finished', async () => {
    vi.stubEnv('VELA_TMDB_READ_TOKEN', 'test-token');
    vi.stubEnv('VELA_TMDB_API_KEY', '');
    server.use(http.get('https://api.themoviedb.org/3/tv/1399', () => HttpResponse.json(show1399)));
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

    renderWithProviders(<LibraryPage />, {
      platform,
      route: '/library?tab=continue',
    });

    expect(await screen.findByText('Game of Thrones')).toBeInTheDocument();
    expect(screen.getByText(strings.library.upNext)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: strings.title.playNext })).toHaveAttribute(
      'href',
      '/title/tv/1399?season=1&episode=2',
    );
    expect(
      screen.getByRole('tab', { name: `${strings.library.tabs.continue} 1` }),
    ).toBeInTheDocument();
  });

  it('shows progress on saved titles that are in the middle of playback', async () => {
    const platform = createTestPlatform();
    await platform.db.library.add({
      profileId: 1,
      mediaType: 'movie',
      tmdbId: -9001,
      title: 'The General',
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

    renderWithProviders(<LibraryPage />, { platform });

    expect(await screen.findByText('The General')).toBeInTheDocument();
    expect(
      await screen.findByRole('progressbar', { name: strings.title.episodeProgress }),
    ).toBeInTheDocument();
  });

  it('does not offer a finished title as Continue', async () => {
    const platform = createTestPlatform();
    await platform.db.progress.upsert({
      profileId: 1,
      mediaType: 'movie',
      tmdbId: -9001,
      season: 0,
      episode: 0,
      positionSeconds: 590,
      durationSeconds: 600,
    });

    renderWithProviders(<LibraryPage />, {
      platform,
      route: '/library?tab=continue',
    });

    expect(await screen.findByText(strings.library.emptyContinueTitle)).toBeInTheDocument();
  });

  it('filters My List and keeps the tab count honest', async () => {
    const user = userEvent.setup();
    const platform = createTestPlatform();
    await platform.db.library.add({
      profileId: 1,
      mediaType: 'movie',
      tmdbId: -9001,
      title: 'The General',
    });
    await platform.db.library.add({
      profileId: 1,
      mediaType: 'movie',
      tmdbId: -9002,
      title: 'Nosferatu',
    });

    renderWithProviders(<LibraryPage />, { platform });

    expect(await screen.findByText('The General')).toBeInTheDocument();
    expect(screen.getByText('Nosferatu')).toBeInTheDocument();
    expect(
      screen.getByRole('tab', { name: `${strings.library.tabs.myList} 2` }),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText(strings.library.filterPlaceholder), 'nosf');

    await waitFor(() => expect(screen.queryByText('The General')).toBeNull());
    expect(screen.getByText('Nosferatu')).toBeInTheDocument();

    await user.type(screen.getByLabelText(strings.library.filterPlaceholder), 'zzzz');
    expect(await screen.findByText(strings.library.noMatchesTitle)).toBeInTheDocument();
    const clear = screen.getAllByRole('button', { name: strings.library.clearFilter }).at(-1);
    expect(clear).toBeDefined();
    await user.click(clear!);
    expect(await screen.findByText('The General')).toBeInTheDocument();
  });

  it('filters My List by media type', async () => {
    const user = userEvent.setup();
    const platform = createTestPlatform();
    await platform.db.library.add({
      profileId: 1,
      mediaType: 'movie',
      tmdbId: -9001,
      title: 'The General',
    });
    await platform.db.library.add({
      profileId: 1,
      mediaType: 'tv',
      tmdbId: -9007,
      title: 'The Adventures of Sherlock Holmes',
    });

    renderWithProviders(<LibraryPage />, { platform });

    expect(await screen.findByText('The General')).toBeInTheDocument();
    expect(screen.getByText('The Adventures of Sherlock Holmes')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText(strings.library.filterType), 'tv');

    await waitFor(() => expect(screen.queryByText('The General')).toBeNull());
    expect(screen.getByText('The Adventures of Sherlock Holmes')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText(strings.library.filterType), 'movie');

    expect(await screen.findByText('The General')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('The Adventures of Sherlock Holmes')).toBeNull());
  });

  it('filters My List by watch status', async () => {
    const user = userEvent.setup();
    const platform = createTestPlatform();
    await platform.db.library.add({
      profileId: 1,
      mediaType: 'movie',
      tmdbId: -9001,
      title: 'The General',
      status: 'planned',
    });
    await platform.db.library.add({
      profileId: 1,
      mediaType: 'movie',
      tmdbId: -9002,
      title: 'Nosferatu',
      status: 'watching',
    });
    await platform.db.library.add({
      profileId: 1,
      mediaType: 'movie',
      tmdbId: -9003,
      title: 'Sherlock Jr.',
      status: 'completed',
    });

    renderWithProviders(<LibraryPage />, { platform });

    expect(await screen.findByText('The General')).toBeInTheDocument();
    expect(screen.getByText('Nosferatu')).toBeInTheDocument();
    expect(screen.getByText('Sherlock Jr.')).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: new RegExp(strings.library.statuses.watching) }),
    );

    await waitFor(() => expect(screen.queryByText('The General')).toBeNull());
    expect(screen.getByText('Nosferatu')).toBeInTheDocument();
    expect(screen.queryByText('Sherlock Jr.')).toBeNull();
  });

  it('keeps a finished title out of Continue even with unfinished progress', async () => {
    const platform = createTestPlatform();
    await platform.db.library.add({
      profileId: 1,
      mediaType: 'movie',
      tmdbId: -9001,
      title: 'The General',
      status: 'completed',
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

    renderWithProviders(<LibraryPage />, {
      platform,
      route: '/library?tab=continue',
    });

    expect(await screen.findByText(strings.library.emptyContinueTitle)).toBeInTheDocument();
  });

  it('clears watch history after confirmation', async () => {
    const user = userEvent.setup();
    const platform = createTestPlatform();
    await platform.db.history.add({
      profileId: 1,
      mediaType: 'movie',
      tmdbId: -9001,
      season: 0,
      episode: 0,
      sourceId: 'test',
    });

    renderWithProviders(<LibraryPage />, {
      platform,
      route: '/library?tab=history',
    });

    expect(await screen.findByText('The General')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /The General/ })).toHaveAttribute(
      'href',
      '/title/movie/-9001?play=1',
    );
    await user.click(screen.getByRole('button', { name: strings.library.clearHistory }));
    const confirm = screen.getAllByRole('button', { name: strings.library.clearHistory }).at(-1);
    expect(confirm).toBeDefined();
    await user.click(confirm!);

    expect(await screen.findByText(strings.library.emptyHistoryTitle)).toBeInTheDocument();
    expect(await platform.db.history.list(1)).toHaveLength(0);
  });

  it('shows an honest empty state instead of a permanent skeleton', async () => {
    renderWithProviders(<LibraryPage />);

    expect(await screen.findByText(strings.library.emptyListTitle)).toBeInTheDocument();
  });
});
