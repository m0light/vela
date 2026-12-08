import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { strings } from '@/lib/strings';
import { renderWithProviders } from '@/test/render';
import type { PlayerDisplayMode } from '@/lib/playback/display-mode';
import type { AudioOption, PlayerQuality, QualityLevel } from './player-types';
import { PlayerSettingsMenu } from './player-settings-menu';

const levels: QualityLevel[] = [
  { index: 0, height: 1080, label: '1080p', frameRate: 24, bitrate: 5_000_000 },
  { index: 1, height: 720, label: '720p', frameRate: 24, bitrate: 2_500_000 },
];

const audioTracks: AudioOption[] = [
  { index: 0, label: 'English', lang: 'en' },
  { index: 1, label: 'French', lang: 'fr' },
];

function menu(overrides: {
  onChooseRate?: (value: number) => void;
  onChooseDisplayMode?: (mode: PlayerDisplayMode) => void;
  quality?: PlayerQuality;
  open?: boolean;
} = {}) {
  return (
    <PlayerSettingsMenu
      open={overrides.open ?? true}
      onOpenChange={() => undefined}
      quality={overrides.quality ?? 'auto'}
      levels={levels}
      onChooseQuality={vi.fn()}
      rate={1}
      onChooseRate={overrides.onChooseRate ?? vi.fn()}
      audioTracks={audioTracks}
      audioTrack={0}
      onChooseAudio={vi.fn()}
      displayMode="fit"
      onChooseDisplayMode={overrides.onChooseDisplayMode ?? vi.fn()}
      sleepDeadline={null}
      sleepAtEnd={false}
      onSleepChange={vi.fn()}
      canPip
      pipActive={false}
      onTogglePip={vi.fn()}
      statsOpen={false}
      onToggleStats={vi.fn()}
      canScreenshot
      onScreenshot={vi.fn()}
      onOpenHelp={vi.fn()}
    />
  );
}

describe('PlayerSettingsMenu', () => {
  it('shows current values and chooses a speed', async () => {
    const user = userEvent.setup();
    const onChooseRate = vi.fn();
    renderWithProviders(menu({ onChooseRate }));

    const speed = screen.getByRole('menuitem', { name: /Speed/ });
    expect(speed).toHaveTextContent('1×');

    await user.click(speed);
    fireEvent.click(await screen.findByRole('menuitemradio', { name: '1.5×' }));

    expect(onChooseRate).toHaveBeenCalledWith(1.5);
  });

  it('exposes quality, display, sleep and advanced actions in the root', () => {
    renderWithProviders(menu());

    expect(screen.getByRole('menuitem', { name: /Quality/ })).toHaveTextContent('Auto');
    expect(screen.getByRole('menuitem', { name: /Display mode/ })).toHaveTextContent('Fit');
    expect(screen.getByRole('menuitem', { name: /Sleep timer/ })).toHaveTextContent('Off');
    expect(screen.getByRole('menuitem', { name: strings.title.stats })).toBeInTheDocument();
    expect(
      screen.getByRole('menuitem', { name: strings.title.screenshot }),
    ).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: strings.title.shortcuts })).toBeInTheDocument();
  });

  it('changes display mode from its submenu', async () => {
    const user = userEvent.setup();
    const onChooseDisplayMode = vi.fn();
    renderWithProviders(menu({ onChooseDisplayMode }));

    await user.click(screen.getByRole('menuitem', { name: /Display mode/ }));
    fireEvent.click(await screen.findByRole('menuitemradio', { name: /Cover/ }));

    expect(onChooseDisplayMode).toHaveBeenCalledWith('zoom');
  });

  it('turns the settings glyph with the menu state', () => {
    const { rerender } = renderWithProviders(menu({ open: false }));
    const trigger = screen.getByRole('button', { name: strings.nav.settings });

    expect(trigger.querySelector('[data-state]')).toHaveAttribute('data-state', 'off');

    rerender(menu({ open: true }));
    expect(trigger.querySelector('[data-state]')).toHaveAttribute('data-state', 'on');
  });
});
