import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { resolveVidyStream } from '@/lib/playback/vidy';
import { resolveVidsrcStream } from '@/lib/playback/vidsrc';
import { qk } from '@/lib/api/query-keys';
import { handleBack } from '@/lib/hooks/use-back-handler';
import { createTestPlatform, renderWithProviders } from '@/test/render';
import { strings } from '@/lib/strings';
import { PlayerButton, nativeRequestKey } from './player-dialog';

const nativePlayer = vi.hoisted(() => ({
  onControlsVisibilityChange: null as ((visible: boolean) => void) | null,
  onProgress: null as
    ((positionSeconds: number, durationSeconds: number, final?: boolean) => void) | null,
  props: null as { startAtSeconds?: number | undefined } | null,
}));

vi.mock('./native-player', () => ({
  NativePlayer: (props: {
    onControlsVisibilityChange?: ((visible: boolean) => void) | undefined;
    onProgress?:
      ((positionSeconds: number, durationSeconds: number, final?: boolean) => void) | undefined;
    startAtSeconds?: number | undefined;
  }) => {
    nativePlayer.onControlsVisibilityChange = props.onControlsVisibilityChange ?? null;
    nativePlayer.onProgress = props.onProgress ?? null;
    nativePlayer.props = { startAtSeconds: props.startAtSeconds };
    return <div data-testid="native-player" />;
  },
}));

vi.mock('@/lib/playback/megaplay', () => ({
  resolveMegaplayStream: vi
    .fn()
    .mockImplementation(async (request: { lane?: string | null }) => ({
      url: 'https://cdn.example/anime.m3u8',
      sources: [],
      thumbnail: null,
      lane: request.lane ?? 'sub',
    })),
}));

vi.mock('@/lib/playback/vidsrc', () => ({
  resolveVidsrcStream: vi
    .fn()
    .mockImplementation(async (request: { lane?: string | null }) => ({
      url: 'https://cdn.example/wraith.m3u8',
      sources: [],
      thumbnail: null,
      lane: request.lane ?? 'h5kq',
    })),
}));

vi.mock('@/lib/playback/vidy', () => ({
  VIDY_SERVERS: [
    { id: 'miami', name: 'Miami', region: 'US', audio: 'original', has4k: true },
    { id: 'boise', name: 'Boise', region: 'US', audio: 'original', has4k: true },
  ],
  resolveVidyStream: vi.fn().mockImplementation(async (request: { lane?: string | null }) => ({
    url: 'https://cdn.example/master.m3u8',
    sources: [],
    thumbnail: null,
    lane: request.lane ?? 'miami',
  })),
}));

vi.mock('@/lib/playback/measure', () => ({
  measureLadder: vi.fn().mockResolvedValue({
    renditions: [{ width: 1920, height: 1080, bitrate: 5_000_000 }],
    throughput: 20_000_000,
    measuredAt: 0,
  }),
}));

function NativeTestPlayer(): React.JSX.Element {
  return (
    <PlayerButton
      src="https://vidy.st/tv/1/1/1"
      title="S1 · E1 · Somewhere Not Here"
      server="vidy.st"
      native={{
        tmdbId: 1,
        mediaType: 'tv',
        season: 1,
        episode: 1,
        titles: ['Vinland Saga'],
        year: '2019',
        imdbId: null,
        runtimeMinutes: 24,
        startAtSeconds: 0,
      }}
    />
  );
}

const CURRENT_REQUEST = {
  tmdbId: 1,
  mediaType: 'tv' as const,
  season: 1,
  episode: 1,
  titles: ['Vinland Saga'],
  year: '2019',
  imdbId: null,
  runtimeMinutes: 24,
  startAtSeconds: 0,
};

const ANIME_REQUEST = { ...CURRENT_REQUEST, anime: true as const };

function AnimeSeriesTestPlayer(): React.JSX.Element {
  return (
    <PlayerButton
      src="https://vidy.st/tv/1/1/1"
      title="S1 · E1 · Somewhere Not Here"
      server="vidy.st"
      native={ANIME_REQUEST}
      series={{
        title: 'Vinland Saga',
        seasonNumber: 1,
        seasonName: 'Season 1',
        episodes: [
          {
            key: nativeRequestKey(ANIME_REQUEST),
            request: ANIME_REQUEST,
            label: '1. Pilot',
            stillPath: null,
          },
        ],
      }}
    />
  );
}

function NativeSeriesTestPlayer(): React.JSX.Element {
  return (
    <PlayerButton
      src="https://vidy.st/tv/1/1/1"
      title="S1 · E1 · Somewhere Not Here"
      server="vidy.st"
      native={CURRENT_REQUEST}
      series={{
        title: 'Vinland Saga',
        seasonNumber: 1,
        seasonName: 'Season 1',
        episodes: [
          {
            key: nativeRequestKey(CURRENT_REQUEST),
            request: CURRENT_REQUEST,
            label: '1. Pilot',
            stillPath: null,
          },
        ],
      }}
    />
  );
}

function testPlatform() {
  const platform = createTestPlatform();
  platform.streams = { setReferer: vi.fn().mockResolvedValue(undefined) };
  platform.setFullscreen = vi.fn().mockResolvedValue(undefined);
  return platform;
}

describe('PlayerButton chrome', () => {
  it('hides the top header with the native player controls', async () => {
    const user = userEvent.setup();
    const platform = testPlatform();

    renderWithProviders(<NativeTestPlayer />, { platform });

    await user.click(screen.getByRole('button', { name: /play/i }));
    await waitFor(() => expect(screen.getByTestId('native-player')).toBeInTheDocument());

    const header = screen.getByRole('button', { name: strings.actions.close }).closest('header');
    expect(header).not.toBeNull();
    expect(header).toHaveClass('opacity-100');

    act(() => nativePlayer.onControlsVisibilityChange?.(false));
    expect(header).toHaveClass('opacity-0');
    expect(header).toHaveClass('pointer-events-none');
    expect(header).toHaveAttribute('inert');
    expect(header?.contains(document.activeElement)).toBe(false);

    act(() => nativePlayer.onControlsVisibilityChange?.(true));
    expect(header).toHaveClass('opacity-100');
    expect(header).not.toHaveAttribute('inert');
  });

  it('names the playing server in the header', async () => {
    const user = userEvent.setup();
    const platform = testPlatform();

    renderWithProviders(<NativeTestPlayer />, { platform });

    await user.click(screen.getByRole('button', { name: /play/i }));
    await waitFor(() => expect(screen.getByTestId('native-player')).toBeInTheDocument());

    expect(await screen.findByText('Wattson')).toBeInTheDocument();
  });

  it('does not show the hardcoded native player pill', async () => {
    const user = userEvent.setup();
    const platform = testPlatform();

    renderWithProviders(<NativeTestPlayer />, { platform });

    await user.click(screen.getByRole('button', { name: /play/i }));
    await waitFor(() => expect(screen.getByTestId('native-player')).toBeInTheDocument());

    expect(screen.queryByText(strings.title.nativePlayer)).not.toBeInTheDocument();
  });

  it('keeps the header free of a fullscreen control', async () => {
    const user = userEvent.setup();
    const platform = testPlatform();

    renderWithProviders(<NativeTestPlayer />, { platform });

    await user.click(screen.getByRole('button', { name: /play/i }));
    await waitFor(() => expect(screen.getByTestId('native-player')).toBeInTheDocument());

    const header = screen.getByRole('button', { name: strings.actions.close }).closest('header');
    expect(header).not.toBeNull();
    expect(
      within(header as HTMLElement).queryByRole('button', { name: strings.actions.fullscreen }),
    ).toBeNull();
  });

  it('hides the loading overlay once the native stream is ready', async () => {
    const user = userEvent.setup();
    const platform = testPlatform();

    renderWithProviders(<NativeTestPlayer />, { platform });

    await user.click(screen.getByRole('button', { name: /play/i }));
    await waitFor(() => expect(screen.getByTestId('native-player')).toBeInTheDocument());
    expect(screen.queryByText(strings.title.playerLoading)).not.toBeInTheDocument();
  });

  it('re-resolves when the server slot changes during playback', async () => {
    const user = userEvent.setup();
    const platform = testPlatform();

    renderWithProviders(<NativeTestPlayer />, { platform });

    await user.click(screen.getByRole('button', { name: /play/i }));
    await waitFor(() => expect(screen.getByTestId('native-player')).toBeInTheDocument());

    const before = vi.mocked(resolveVidyStream).mock.calls.length;

    await user.click(screen.getByRole('button', { name: strings.title.episodes }));
    await user.click(screen.getByRole('button', { name: strings.title.source }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Wattson' }));

    // `auto` and the Wattson slot normalise to the same host, so this only
    // works if the switch bumps the attempt instead of relying on `activeServer`.
    await waitFor(() => {
      expect(vi.mocked(resolveVidyStream).mock.calls.length).toBeGreaterThan(before);
    });
  });

  it('updates the header source pill when a server is picked manually', async () => {
    const user = userEvent.setup();
    const platform = testPlatform();

    renderWithProviders(<NativeTestPlayer />, { platform });

    await user.click(screen.getByRole('button', { name: /play/i }));
    await waitFor(() => expect(screen.getByTestId('native-player')).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: strings.title.episodes }));
    await user.click(screen.getByRole('button', { name: strings.title.source }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Wraith' }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^Source: / })).toHaveTextContent('Wraith');
    });
    expect(vi.mocked(resolveVidsrcStream)).toHaveBeenCalled();
  });

  it('shows the playing lane when a pinned server falls back', async () => {
    vi.mocked(resolveVidsrcStream).mockRejectedValueOnce(new Error('unavailable'));
    const user = userEvent.setup();
    const platform = testPlatform();

    renderWithProviders(<NativeTestPlayer />, { platform });

    await user.click(screen.getByRole('button', { name: /play/i }));
    await waitFor(() => expect(screen.getByTestId('native-player')).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: strings.title.episodes }));
    await user.click(screen.getByRole('button', { name: strings.title.source }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Wraith' }));

    const source = await screen.findByRole('button', {
      name: /^Source: Wraith — Playing from Wattson/,
    });
    expect(within(source).getByText('Playing from Wattson')).toBeInTheDocument();
  });

  it('does not name a general pinned server on an anime series', async () => {
    const user = userEvent.setup();
    const platform = testPlatform();
    await platform.db.settings.setMany({ preferredServer: '"vidsrc.pm"' });

    renderWithProviders(<AnimeSeriesTestPlayer />, { platform });

    await screen.findByRole('button', { name: 'Play on Wraith' });
    await user.click(screen.getByRole('button', { name: /play/i }));
    await waitFor(() => expect(screen.getByTestId('native-player')).toBeInTheDocument());

    const source = screen.getByRole('button', { name: /^Source: / });
    expect(source).not.toHaveTextContent('Wraith');
    expect(source).toHaveTextContent('Sparrow');
  });

  it('does not blank the player when the current episode is clicked again', async () => {
    const user = userEvent.setup();
    const platform = testPlatform();

    renderWithProviders(<NativeSeriesTestPlayer />, { platform });

    await user.click(screen.getByRole('button', { name: /play/i }));
    await waitFor(() => expect(screen.getByTestId('native-player')).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: strings.title.episodes }));
    await user.click(screen.getByText('1. Pilot'));

    expect(screen.getByTestId('native-player')).toBeInTheDocument();
    expect(screen.queryByText(strings.title.playerLoading)).not.toBeInTheDocument();
  });

  it('closes the episode panel on Escape before the player', async () => {
    const user = userEvent.setup();
    const platform = testPlatform();

    renderWithProviders(<NativeSeriesTestPlayer />, { platform });

    await user.click(screen.getByRole('button', { name: /play/i }));
    await waitFor(() => expect(screen.getByTestId('native-player')).toBeInTheDocument());

    const episodes = screen.getByRole('button', { name: strings.title.episodes });
    await user.click(episodes);
    expect(episodes).toHaveAttribute('aria-expanded', 'true');

    fireEvent.keyDown(document, { key: 'Escape' });

    await waitFor(() => expect(episodes).toHaveAttribute('aria-expanded', 'false'));
    expect(screen.getByTestId('native-player')).toBeInTheDocument();
  });

  it('hides the native system bars for the whole playback session', async () => {
    const user = userEvent.setup();
    const platform = { ...testPlatform(), kind: 'native' as const };

    renderWithProviders(<NativeTestPlayer />, { platform });

    await user.click(screen.getByRole('button', { name: /play/i }));
    await waitFor(() => expect(screen.getByTestId('native-player')).toBeInTheDocument());
    expect(platform.setFullscreen).toHaveBeenCalledWith(true);

    act(() => {
      expect(handleBack()).toBe(true);
    });
    await waitFor(() => expect(screen.queryByTestId('native-player')).not.toBeInTheDocument());
    expect(platform.setFullscreen).toHaveBeenCalledWith(false);
  });
});

describe('native progress', () => {
  it('persists playback progress for the request in the player', async () => {
    const user = userEvent.setup();
    const platform = testPlatform();

    renderWithProviders(<NativeTestPlayer />, { platform });

    await user.click(screen.getByRole('button', { name: /play/i }));
    await waitFor(() => expect(nativePlayer.onProgress).not.toBeNull());

    act(() => nativePlayer.onProgress?.(120, 600));

    await waitFor(async () => {
      const rows = await platform.db.progress.list(1);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        profileId: 1,
        mediaType: 'tv',
        tmdbId: 1,
        season: 1,
        episode: 1,
        positionSeconds: 120,
        durationSeconds: 600,
      });
    });
  });

  it('refreshes the progress list only on the final report', async () => {
    const user = userEvent.setup();
    const platform = testPlatform();

    const view = renderWithProviders(<NativeTestPlayer />, { platform });
    await user.click(screen.getByRole('button', { name: /play/i }));
    await waitFor(() => expect(nativePlayer.onProgress).not.toBeNull());

    const invalidate = vi.spyOn(view.queryClient, 'invalidateQueries');

    act(() => nativePlayer.onProgress?.(120, 600));
    await waitFor(async () => {
      expect((await platform.db.progress.list(1)).length).toBe(1);
    });
    expect(invalidate).not.toHaveBeenCalled();

    act(() => nativePlayer.onProgress?.(130, 600, true));
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: qk.progress(1) }));
  });
});
