import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { strings } from '@/lib/strings';
import { SeekBar } from './player-timeline';
import { createVideoClock } from './use-video-progress';

function fakeVideo(duration: number, current = 0): HTMLVideoElement {
  const video = document.createElement('video');
  Object.defineProperty(video, 'duration', { configurable: true, get: () => duration });
  Object.defineProperty(video, 'currentTime', {
    configurable: true,
    get: () => current,
    set: (value: number) => {
      current = value;
    },
  });
  Object.defineProperty(video, 'buffered', {
    configurable: true,
    get: () => ({ length: 0, start: () => 0, end: () => 0 }),
  });
  return video;
}

describe('SeekBar', () => {
  it('commits a pointer drag once, on release', () => {
    const video = fakeVideo(600);
    const onSeek = vi.fn();
    render(
      <SeekBar
        clock={createVideoClock({ current: video })}
        active
        loopA={null}
        loopB={null}
        onSeek={onSeek}
      />,
    );

    const slider = screen.getByRole('slider', { name: strings.title.seek });

    fireEvent.pointerDown(slider, { pointerId: 1 });
    fireEvent.change(slider, { target: { value: '120' } });
    fireEvent.change(slider, { target: { value: '180' } });
    expect(onSeek).not.toHaveBeenCalled();

    fireEvent.pointerUp(slider, { pointerId: 1 });
    expect(onSeek).toHaveBeenCalledTimes(1);
    expect(onSeek).toHaveBeenCalledWith(180);
  });

  it('treats a change without a pointer press as a discrete keyboard seek', () => {
    const video = fakeVideo(600);
    const onSeek = vi.fn();
    render(
      <SeekBar
        clock={createVideoClock({ current: video })}
        active
        loopA={null}
        loopB={null}
        onSeek={onSeek}
      />,
    );

    fireEvent.change(screen.getByRole('slider', { name: strings.title.seek }), {
      target: { value: '300' },
    });
    expect(onSeek).toHaveBeenCalledWith(300);
  });

  it('keeps the default thumb visible and adds a desktop hit area variant', () => {
    const video = fakeVideo(600);
    const clock = createVideoClock({ current: video });
    const view = render(
      <SeekBar clock={clock} active loopA={null} loopB={null} onSeek={vi.fn()} />,
    );

    expect(screen.getByTestId('seek-bar')).toHaveClass('h-4');
    expect(screen.getByTestId('seek-thumb')).not.toHaveClass('opacity-0');

    view.rerender(
      <SeekBar
        clock={clock}
        active
        loopA={null}
        loopB={null}
        onSeek={vi.fn()}
        variant="desktop"
      />,
    );

    expect(screen.getByTestId('seek-bar')).toHaveClass('h-6');
    expect(screen.getByTestId('seek-thumb')).toHaveClass('opacity-0');
    expect(screen.getByTestId('seek-thumb')).toHaveClass('transition-opacity');
  });
});
