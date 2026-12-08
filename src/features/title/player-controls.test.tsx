import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PlaybackClock } from '@/lib/playback/clock';
import { strings } from '@/lib/strings';
import { renderWithProviders } from '@/test/render';
import { PlayerControls } from './player-controls';

const clock: PlaybackClock = {
  read: () => ({ current: 0, duration: 600, buffered: [] }),
  subscribe: () => () => undefined,
  isPaused: () => true,
};

function controls(overrides: { playing?: boolean; muted?: boolean } = {}) {
  return (
    <PlayerControls
      clock={clock}
      active
      playing={overrides.playing ?? false}
      volume={0.8}
      muted={overrides.muted ?? false}
      boost={1}
      onPrevious={vi.fn()}
      onNext={vi.fn()}
      onTogglePlay={vi.fn()}
      onToggleMute={vi.fn()}
      onChangeVolume={vi.fn()}
      onSeek={vi.fn()}
      subtitlesMenu={<span />}
      settingsMenu={<span />}
      fullscreen={false}
      onToggleFullscreen={vi.fn()}
      sleepRemaining={null}
      onOpenSleep={vi.fn()}
      loopA={null}
      loopB={null}
      loopActive={false}
      onClearLoop={vi.fn()}
    />
  );
}

describe('PlayerControls icons', () => {
  it('keeps play/pause as one button with a two-state swap', () => {
    const { rerender } = renderWithProviders(controls());
    const play = screen.getByRole('button', { name: strings.title.play });

    expect(play.querySelector('[data-state]')).toHaveAttribute('data-state', 'first');
    expect(play.querySelectorAll('svg')).toHaveLength(2);

    rerender(controls({ playing: true }));
    const pause = screen.getByRole('button', { name: strings.title.pause });

    expect(screen.getAllByRole('button', { name: strings.title.pause })).toHaveLength(1);
    expect(pause.querySelector('[data-state]')).toHaveAttribute('data-state', 'second');
  });

  it('swaps the mute glyph without changing the button', () => {
    const { rerender } = renderWithProviders(controls());
    const mute = screen.getByRole('button', { name: strings.title.mute });

    expect(mute.querySelector('[data-state]')).toHaveAttribute('data-state', 'first');

    rerender(controls({ muted: true }));
    const unmute = screen.getByRole('button', { name: strings.title.unmute });

    expect(unmute.querySelector('[data-state]')).toHaveAttribute('data-state', 'second');
  });
});
