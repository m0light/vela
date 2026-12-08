import { act, createEvent, fireEvent, screen, within } from '@testing-library/react';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { NativeStream } from '@/lib/playback/types';
import { strings } from '@/lib/strings';
import { renderWithProviders } from '@/test/render';
import { NativePlayer, type NativePlayerHandle } from './native-player';

const stream: NativeStream = {
  url: 'https://example.com/movie.mp4',
  sources: [],
  thumbnail: null,
  lane: null,
  format: 'file',
};

function renderPlayer(): void {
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
}

describe('NativePlayer subtitle offset shortcuts', () => {
  it('shifts the offset with Z / X and shows the new value on screen', () => {
    renderPlayer();

    expect(screen.queryByText('Subtitle offset')).not.toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'x' });
    expect(screen.getByText('+0.1 s')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'z' });
    expect(screen.getByText('0.0 s')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Z', shiftKey: true });
    expect(screen.getByText('−0.5 s')).toBeInTheDocument();
  });

  it('hides the offset feedback after a moment', () => {
    vi.useFakeTimers();
    try {
      renderPlayer();
      fireEvent.keyDown(window, { key: 'x' });
      expect(screen.getByText('+0.1 s')).toBeInTheDocument();

      act(() => {
        vi.advanceTimersByTime(1500);
      });

      expect(screen.queryByText('+0.1 s')).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('NativePlayer keyboard and layers', () => {
  function renderKeyboardPlayer(onToggleFullscreen = vi.fn()) {
    return renderWithProviders(
      <NativePlayer
        stream={stream}
        title="Movie"
        startAtSeconds={0}
        autoplay={false}
        fullscreen={false}
        onToggleFullscreen={onToggleFullscreen}
        subtitleRequest={null}
      />,
    );
  }

  it('keeps F working after a transport button has focus', () => {
    const onToggleFullscreen = vi.fn();
    renderKeyboardPlayer(onToggleFullscreen);

    const settings = screen.getByRole('button', { name: strings.nav.settings });
    settings.focus();
    fireEvent.keyDown(settings, { key: 'f' });

    expect(onToggleFullscreen).toHaveBeenCalled();
  });

  it('does not toggle playback with Space on a focused button', () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    try {
      renderKeyboardPlayer();
      const settings = screen.getByRole('button', { name: strings.nav.settings });
      settings.focus();
      fireEvent.keyDown(settings, { key: ' ' });
      expect(play).not.toHaveBeenCalled();
    } finally {
      vi.restoreAllMocks();
    }
  });

  it('closes the help sheet through the layer handle', () => {
    const ref = createRef<NativePlayerHandle>();
    renderWithProviders(
      <NativePlayer
        ref={ref}
        stream={stream}
        title="Movie"
        startAtSeconds={0}
        autoplay={false}
        fullscreen={false}
        onToggleFullscreen={vi.fn()}
        subtitleRequest={null}
      />,
    );

    fireEvent.keyDown(window, { key: '?' });
    expect(screen.getByRole('dialog', { name: strings.title.playerShortcuts })).toBeInTheDocument();

    act(() => {
      expect(ref.current?.closeTopLayer()).toBe(true);
    });

    expect(
      screen.queryByRole('dialog', { name: strings.title.playerShortcuts }),
    ).not.toBeInTheDocument();
  });

  it('ignores media shortcuts while the help sheet is open', () => {
    const onToggleFullscreen = vi.fn();
    renderKeyboardPlayer(onToggleFullscreen);

    fireEvent.keyDown(window, { key: '?' });
    fireEvent.keyDown(window, { key: 'f' });

    expect(onToggleFullscreen).not.toHaveBeenCalled();
  });

  it('labels J and L separately', () => {
    renderKeyboardPlayer();

    fireEvent.keyDown(window, { key: '?' });

    const backRow = screen.getByText('J').closest('div');
    const forwardRow = screen.getByText('L').closest('div');
    expect(backRow).not.toBeNull();
    expect(forwardRow).not.toBeNull();
    expect(within(backRow as HTMLElement).getByText('Back 10 seconds')).toBeInTheDocument();
    expect(within(forwardRow as HTMLElement).getByText('Forward 10 seconds')).toBeInTheDocument();
  });
});

describe('NativePlayer desktop chrome', () => {
  it('renders labeled Subtitles and Settings controls without the old hide button', () => {
    renderPlayer();

    expect(screen.getByRole('button', { name: /Subtitles/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Settings/ })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Hide controls' }),
    ).not.toBeInTheDocument();
  });
});

describe('NativePlayer timeline', () => {
  function renderWithMedia(
    onProgress?: (position: number, duration: number, final?: boolean) => void,
  ) {
    const view = renderWithProviders(
      <NativePlayer
        stream={stream}
        title="Movie"
        startAtSeconds={0}
        autoplay={false}
        fullscreen={false}
        onToggleFullscreen={vi.fn()}
        subtitleRequest={null}
        onProgress={onProgress}
      />,
    );
    const video = view.container.querySelector('video');
    if (!video) throw new Error('video element missing');

    let currentTime = 0;
    Object.defineProperty(video, 'duration', { configurable: true, get: () => 600 });
    Object.defineProperty(video, 'currentTime', {
      configurable: true,
      get: () => currentTime,
      set: (value: number) => {
        currentTime = value;
      },
    });
    Object.defineProperty(video, 'buffered', {
      configurable: true,
      get: () => ({ length: 0, start: () => 0, end: () => 0 }),
    });

    act(() => {
      video.dispatchEvent(new Event('loadedmetadata'));
    });

    return { video, container: view.container, unmount: view.unmount };
  }

  function timeUpdate(video: HTMLVideoElement, seconds: number): void {
    video.currentTime = seconds;
    act(() => {
      video.dispatchEvent(new Event('timeupdate'));
    });
  }

  it('updates the clock and seek bar on timeupdate', () => {
    const { video } = renderWithMedia();

    timeUpdate(video, 65);

    expect(screen.getByText('1:05 / 10:00')).toBeInTheDocument();
    expect(screen.getByRole('slider', { name: 'Seek' })).toHaveAttribute(
      'aria-valuetext',
      '1:05 / 10:00',
    );
  });

  it('stops repainting the clock while the controls are hidden, then resyncs', () => {
    vi.useFakeTimers();
    try {
      const { video } = renderWithMedia();

      act(() => {
        video.dispatchEvent(new Event('play'));
      });
      act(() => {
        vi.advanceTimersByTime(3000);
      });

      timeUpdate(video, 65);
      expect(screen.queryByText('1:05 / 10:00')).not.toBeInTheDocument();

      fireEvent.pointerMove(video);
      expect(screen.getByText('1:05 / 10:00')).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('reports the final position when the player closes', () => {
    const onProgress = vi.fn();
    const { video, unmount } = renderWithMedia(onProgress);

    timeUpdate(video, 120);
    onProgress.mockClear();

    unmount();

    expect(onProgress).toHaveBeenCalledWith(120, 600, true);
  });

  it('reveals the chrome on the first click without pausing', () => {
    vi.useFakeTimers();
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    try {
      const { video } = renderWithMedia();
      act(() => video.dispatchEvent(new Event('play')));
      act(() => vi.advanceTimersByTime(3000));

      expect(
        screen.getByRole('button', { name: strings.nav.settings }).closest('[inert]'),
      ).not.toBeNull();

      fireEvent.click(video);
      act(() => vi.advanceTimersByTime(300));

      expect(play).not.toHaveBeenCalled();
      expect(
        screen.getByRole('button', { name: strings.nav.settings }).closest('[inert]'),
      ).toBeNull();
    } finally {
      vi.useRealTimers();
      vi.restoreAllMocks();
    }
  });

  it('pauses on the next click once the chrome is visible', () => {
    vi.useFakeTimers();
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    try {
      const { video } = renderWithMedia();
      act(() => video.dispatchEvent(new Event('play')));
      act(() => vi.advanceTimersByTime(3000));

      fireEvent.click(video);
      act(() => vi.advanceTimersByTime(300));
      fireEvent.click(video);
      act(() => vi.advanceTimersByTime(300));

      expect(play).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
      vi.restoreAllMocks();
    }
  });

  it('absorbs the pointer move that woke the chrome', () => {
    vi.useFakeTimers();
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    try {
      const { video } = renderWithMedia();
      act(() => video.dispatchEvent(new Event('play')));
      act(() => vi.advanceTimersByTime(3000));

      fireEvent.pointerMove(video, { pointerType: 'mouse' });
      fireEvent.click(video);
      act(() => vi.advanceTimersByTime(300));
      expect(play).not.toHaveBeenCalled();

      act(() => vi.advanceTimersByTime(1300));
      fireEvent.click(video);
      act(() => vi.advanceTimersByTime(300));
      expect(play).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
      vi.restoreAllMocks();
    }
  });

  it('suppresses the context menu and reveals the chrome on right-click', () => {
    vi.useFakeTimers();
    try {
      const { video } = renderWithMedia();
      act(() => video.dispatchEvent(new Event('play')));
      act(() => vi.advanceTimersByTime(3000));

      const event = createEvent.contextMenu(video);
      fireEvent(video, event);

      expect(event.defaultPrevented).toBe(true);
      expect(
        screen.getByRole('button', { name: strings.nav.settings }).closest('[inert]'),
      ).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('renders the paused state as a non-interactive glyph', () => {
    const { video } = renderWithMedia();
    act(() => video.dispatchEvent(new Event('canplay')));

    const glyph = screen.getByTestId('player-paused-glyph');
    expect(glyph).toHaveClass('pointer-events-none');
    expect(glyph.tagName).not.toBe('BUTTON');
  });
});
