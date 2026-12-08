import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { strings } from '@/lib/strings';
import { createTestPlatform, renderWithProviders } from '@/test/render';

/**
 * Every server on a shell with native lanes must stay inside Vela's player.
 * A failed resolution shows the same error surface and never hands the screen
 * to the provider's iframe.
 */

vi.mock('./use-playback-session', () => ({
  usePlaybackSession: () => ({
    state: {
      phase: 'fallback',
      request: null,
      playingRequest: null,
      stream: null,
      lane: null,
      fallbackReason: 'failed',
    },
    reportFatal: vi.fn(),
    clearExclusions: vi.fn(),
  }),
}));

vi.mock('./native-player', () => ({
  NativePlayer: () => <div data-testid="native-player" />,
}));

import { PlayerButton } from './player-dialog';

describe('player surface', () => {
  it('shows the Vela error instead of an iframe when a server fails', async () => {
    const user = userEvent.setup();
    const platform = createTestPlatform();
    platform.streams = { setReferer: vi.fn().mockResolvedValue(undefined) };

    renderWithProviders(
      <PlayerButton
        src="https://vidy.st/embed/movie/550"
        title="Fight Club"
        server="vidy.st"
        native={{
          tmdbId: 550,
          mediaType: 'movie',
          titles: ['Fight Club'],
          year: '1999',
          imdbId: null,
          runtimeMinutes: 139,
          startAtSeconds: 0,
        }}
      />,
      { platform },
    );

    await user.click(screen.getByRole('button', { name: /play/i }));

    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText(strings.title.noSourceWorked)).toBeInTheDocument();
    expect(within(alert).getByRole('button', { name: strings.title.chooseServer })).toBeInTheDocument();
    expect(screen.queryByTestId('native-player')).toBeNull();
    expect(document.querySelector('iframe')).toBeNull();
  });
});
