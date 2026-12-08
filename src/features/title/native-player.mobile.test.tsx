import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { NativePlayerEvent } from '@/lib/playback/native-player-types';
import type { PlayerDisplayMode } from '@/lib/playback/display-mode';
import type { NativeStream } from '@/lib/playback/types';
import type { PlayerAdapter } from '@/lib/platform/types';
import { strings } from '@/lib/strings';
import { createTestPlatform, renderWithProviders } from '@/test/render';
import { NativePlayer } from './native-player';
import { SMALL_PLAYER_QUERY } from './use-small-player';

const stream: NativeStream = {
  url: 'https://example.com/movie.mp4',
  sources: [],
  thumbnail: null,
  lane: null,
  format: 'file',
};

function stubSmallViewport(): void {
  vi.stubGlobal('matchMedia', (query: string): MediaQueryList => {
    const matches = query === SMALL_PLAYER_QUERY;
    return {
      matches,
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    } as MediaQueryList;
  });
}

function stubLargeViewport(): void {
  vi.stubGlobal('matchMedia', (query: string): MediaQueryList => {
    const matches = query !== SMALL_PLAYER_QUERY && query.includes('prefers-color-scheme');
    return {
      matches,
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    } as MediaQueryList;
  });
}

const subtitleRequest = {
  tmdbId: 550,
  imdbId: null,
  mediaType: 'movie' as const,
  titles: ['Movie'],
  year: null,
  season: null,
  episode: null,
};

afterEach(() => {
  vi.unstubAllGlobals();
});

function fakePlayer(): {
  adapter: PlayerAdapter;
  calls: {
    open: { stream: string; format: string }[];
    play: number;
    pause: number;
    seek: number[];
    volume: { volume: number; muted: boolean }[];
    rate: number[];
    quality: (number | 'auto')[];
    displayModes: PlayerDisplayMode[];
    audio: (string | null)[];
    subtitles: (string | null)[];
  };
  emit: (event: NativePlayerEvent) => void;
} {
  let listener: ((event: NativePlayerEvent) => void) | null = null;
  const calls = {
    open: [] as { stream: string; format: string }[],
    play: 0,
    pause: 0,
    seek: [] as number[],
    volume: [] as { volume: number; muted: boolean }[],
    rate: [] as number[],
    quality: [] as (number | 'auto')[],
    displayModes: [] as PlayerDisplayMode[],
    audio: [] as (string | null)[],
    subtitles: [] as (string | null)[],
  };
  const adapter: PlayerAdapter = {
    async open(request) {
      calls.open.push(request);
    },
    async close() {},
    async play() {
      calls.play += 1;
    },
    async pause() {
      calls.pause += 1;
    },
    async seek(seconds) {
      calls.seek.push(seconds);
    },
    async setVolume(volume, muted) {
      calls.volume.push({ volume, muted });
    },
    async setRate(rate) {
      calls.rate.push(rate);
    },
    async setQuality(height) {
      calls.quality.push(height);
    },
    async setDisplayMode(mode) {
      calls.displayModes.push(mode);
    },
    async setAudio(trackId) {
      calls.audio.push(trackId);
    },
    async setSubtitle(trackId) {
      calls.subtitles.push(trackId);
    },
    async onEvent(next) {
      listener = next;
      return () => {
        listener = null;
      };
    },
  };
  return {
    adapter,
    calls,
    emit(event) {
      listener?.(event);
    },
  };
}

describe('NativePlayer on a small screen', () => {
  it('renders the floating deck instead of the desktop control bar', () => {
    stubSmallViewport();
    renderWithProviders(
      <NativePlayer
        stream={stream}
        title="Movie"
        startAtSeconds={0}
        autoplay={false}
        fullscreen={false}
        onToggleFullscreen={vi.fn()}
        subtitleRequest={null}
      />,
    );

    expect(screen.getByRole('button', { name: /Subtitles: Off/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: strings.nav.settings })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: strings.title.mute })).not.toBeInTheDocument();
    expect(screen.getByRole('slider', { name: strings.title.seek })).toBeInTheDocument();
  });

  it('keeps the desktop bar when the viewport is large', () => {
    stubLargeViewport();

    renderWithProviders(
      <NativePlayer
        stream={stream}
        title="Movie"
        startAtSeconds={0}
        autoplay={false}
        fullscreen={false}
        onToggleFullscreen={vi.fn()}
        subtitleRequest={null}
      />,
    );

    expect(screen.queryByRole('button', { name: /Subtitles: Off/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: strings.title.mute })).toBeInTheDocument();
  });

  it('drives the Thumbs Dock through the native adapter', async () => {
    stubSmallViewport();
    const player = fakePlayer();
    renderWithProviders(
      <NativePlayer
        stream={stream}
        title="Movie"
        startAtSeconds={0}
        autoplay
        fullscreen={false}
        onToggleFullscreen={vi.fn()}
        subtitleRequest={null}
      />,
      { platform: createTestPlatform({ player: player.adapter }) },
    );

    await waitFor(() => expect(player.calls.open).toHaveLength(1));
    expect(player.calls.open[0]).toMatchObject({ stream: stream.url, format: 'file' });

    act(() => {
      player.emit({
        type: 'position',
        positionSeconds: 30,
        durationSeconds: 120,
        playing: true,
        playWhenReady: true,
        bufferedEndSeconds: 90,
        videoHeight: 1080,
      });
    });

    expect(await screen.findByText('0:30 / 2:00')).toBeInTheDocument();
    expect(document.querySelector('.vela-player')?.getAttribute('data-native-ready')).toBe('true');

    fireEvent.click(screen.getByRole('button', { name: strings.title.pause }));
    expect(player.calls.pause).toBe(1);

    const playButtons = screen.getAllByRole('button', { name: strings.title.play });
    fireEvent.click(playButtons[0]!);
    expect(player.calls.play).toBe(1);

    fireEvent.click(screen.getByRole('button', { name: strings.title.shortcutLabels.seekForward }));
    expect(player.calls.seek.at(-1)).toBeCloseTo(40, 0);
  });

  it('selects native quality, audio and embedded subtitle tracks', async () => {
    const user = userEvent.setup();
    stubLargeViewport();
    const player = fakePlayer();
    renderWithProviders(
      <NativePlayer
        stream={stream}
        title="Movie"
        startAtSeconds={0}
        autoplay
        fullscreen={false}
        onToggleFullscreen={vi.fn()}
        subtitleRequest={subtitleRequest}
      />,
      { platform: createTestPlatform({ player: player.adapter }) },
    );

    await waitFor(() => expect(player.calls.open).toHaveLength(1));

    act(() => {
      player.emit({
        type: 'position',
        positionSeconds: 30,
        durationSeconds: 120,
        playing: true,
        playWhenReady: true,
        bufferedEndSeconds: 90,
        videoHeight: 1080,
      });
      player.emit({
        type: 'levels',
        levels: [
          { height: 1080, bitrate: 5_000_000 },
          { height: 720, bitrate: 2_500_000 },
        ],
        selectedHeight: null,
      });
      player.emit({
        type: 'tracks',
        audio: [
          { id: 'audio:0:0', label: 'English', language: 'en', selected: true, forced: false },
          { id: 'audio:1:0', label: 'French', language: 'fr', selected: false, forced: false },
        ],
        subtitles: [
          { id: 'text:2:0', label: 'English', language: 'en', selected: false, forced: false },
          { id: 'text:3:0', label: 'Arabic', language: 'ar', selected: false, forced: false },
        ],
      });
    });

    // The subtitle controller auto-selects the Arabic embedded track and the
    // engine is told to render exactly that one.
    await waitFor(() => expect(player.calls.subtitles.at(-1)).toBe('text:3:0'));

    await user.click(screen.getByRole('button', { name: strings.nav.settings }));
    await user.click(await screen.findByRole('menuitem', { name: /Quality/ }));
    fireEvent.click(await screen.findByRole('menuitemradio', { name: '720p' }));
    expect(player.calls.quality.at(-1)).toBe(720);

    await user.click(screen.getByRole('button', { name: strings.nav.settings }));
    await user.click(await screen.findByRole('menuitem', { name: /Audio/ }));
    fireEvent.click(await screen.findByRole('menuitemradio', { name: /French/ }));
    expect(player.calls.audio.at(-1)).toBe('audio:1:0');

    act(() => {
      player.emit({ type: 'cues', presentationTimeSeconds: 20, text: 'مرحبا' });
    });
    expect(await screen.findByText('مرحبا')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: strings.subtitles.title }));
    fireEvent.click(await screen.findByRole('button', { name: strings.subtitles.off }));
    expect(player.calls.subtitles.at(-1)).toBeNull();
  });

  it('hides the chrome immediately and restores it on the first tap', async () => {
    stubSmallViewport();
    const player = fakePlayer();
    renderWithProviders(
      <NativePlayer
        stream={stream}
        title="Movie"
        startAtSeconds={0}
        autoplay
        fullscreen={false}
        onToggleFullscreen={vi.fn()}
        subtitleRequest={null}
      />,
      { platform: createTestPlatform({ player: player.adapter }) },
    );

    await waitFor(() => expect(player.calls.open).toHaveLength(1));
    act(() => {
      player.emit({
        type: 'position',
        positionSeconds: 30,
        durationSeconds: 120,
        playing: true,
        playWhenReady: true,
        bufferedEndSeconds: 90,
        videoHeight: 1080,
      });
    });

    const root = document.querySelector('.vela-player');
    expect(root?.getAttribute('data-native-controls')).toBe('true');

    fireEvent.click(screen.getByTestId('player-hide-controls'));
    expect(root?.getAttribute('data-native-controls')).toBe('false');
    expect(player.calls.pause).toBe(0);

    fireEvent.click(document.querySelector('[data-native-gesture="true"]')!);
    expect(root?.getAttribute('data-native-controls')).toBe('true');
    expect(player.calls.pause).toBe(0);
  });

  it('cycles the display mode and applies it to the native engine', async () => {
    stubSmallViewport();
    const player = fakePlayer();
    renderWithProviders(
      <NativePlayer
        stream={stream}
        title="Movie"
        startAtSeconds={0}
        autoplay
        fullscreen={false}
        onToggleFullscreen={vi.fn()}
        subtitleRequest={null}
      />,
      { platform: createTestPlatform({ player: player.adapter }) },
    );

    await waitFor(() => expect(player.calls.open).toHaveLength(1));
    fireEvent.click(screen.getByRole('button', { name: strings.nav.settings }));
    fireEvent.click(screen.getByRole('button', { name: strings.title.displayMode }));
    fireEvent.click(screen.getByTestId('player-display-mode'));
    expect(
      await screen.findByRole('button', { name: `${strings.title.displayMode}: Stretch` }),
    ).toBeInTheDocument();
    await waitFor(() => expect(player.calls.displayModes.at(-1)).toBe('fill'));

    fireEvent.click(screen.getByTestId('player-display-mode'));
    await waitFor(() => expect(player.calls.displayModes.at(-1)).toBe('zoom'));
  });

  it('rotates the activity when the shell supports orientation', async () => {
    stubSmallViewport();
    const player = fakePlayer();
    const setOrientation = vi.fn().mockResolvedValue(undefined);
    const platform = {
      ...createTestPlatform({ player: player.adapter }),
      setOrientation,
    };
    renderWithProviders(
      <NativePlayer
        stream={stream}
        title="Movie"
        startAtSeconds={0}
        autoplay
        fullscreen={false}
        onToggleFullscreen={vi.fn()}
        subtitleRequest={null}
      />,
      { platform },
    );

    fireEvent.click(screen.getByTestId('player-rotate'));
    expect(setOrientation).toHaveBeenCalledWith('landscape');
    expect(
      screen.getByRole('button', { name: strings.title.rotateToPortrait }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('player-rotate'));
    expect(setOrientation).toHaveBeenLastCalledWith('portrait');
  });
});
