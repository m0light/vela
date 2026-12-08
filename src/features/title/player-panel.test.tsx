import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { ServerOption } from '@/lib/playback/server-labels';
import { strings } from '@/lib/strings';
import { renderWithProviders } from '@/test/render';
import { PlayerSidePanel } from './player-panel';

const SERVERS: readonly ServerOption[] = [
  { id: 'auto', label: 'auto', anime: false },
  { id: 'vidnest', label: 'Wattson', anime: false },
  { id: 'vidy', label: 'Wraith', anime: false },
];

function panel(
  overrides: Partial<React.ComponentProps<typeof PlayerSidePanel>> = {},
): React.JSX.Element {
  return (
    <PlayerSidePanel
      title="Fight Club"
      server="auto"
      servers={SERVERS}
      onServerChange={vi.fn()}
      onClose={vi.fn()}
      onOpenExternal={vi.fn()}
      {...overrides}
    />
  );
}

describe('PlayerSidePanel source control', () => {
  it('shows the preference and what is actually playing', () => {
    renderWithProviders(panel({ activeServerLabel: 'Wattson' }));

    const source = screen.getByRole('button', { name: /Source/ });
    expect(source).toHaveTextContent(/Auto/);
    expect(screen.getByText('Playing from Wattson')).toBeInTheDocument();
  });

  it('disables the source control and announces a switch', () => {
    renderWithProviders(panel({ switching: true, activeServerLabel: 'Wattson' }));

    expect(screen.getByRole('button', { name: /Source/ })).toBeDisabled();
    expect(screen.getByText('Switching to Wattson…')).toBeInTheDocument();
  });

  it('names the chosen server while switching', () => {
    renderWithProviders(panel({ server: 'vidy', switching: true, activeServerLabel: null }));

    expect(screen.getByText('Switching to Wraith…')).toBeInTheDocument();
  });

  it('changes the server from the menu', async () => {
    const user = userEvent.setup();
    const onServerChange = vi.fn();
    renderWithProviders(panel({ onServerChange }));

    await user.click(screen.getByRole('button', { name: /Source/ }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Wattson' }));

    expect(onServerChange).toHaveBeenCalledWith('vidnest');
  });
});

describe('PlayerSidePanel spoilers', () => {
  it('labels spoilers by the action', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      panel({
        series: {
          title: 'Vinland Saga',
          seasonNumber: 1,
          episodes: [
            {
              key: 'ep-1',
              request: {
                tmdbId: 1,
                mediaType: 'tv',
                season: 1,
                episode: 1,
                titles: ['Vinland Saga'],
                year: '2019',
                imdbId: null,
                runtimeMinutes: 24,
                startAtSeconds: 0,
              },
              label: '1. Pilot',
              stillPath: null,
            },
          ],
        },
      }),
    );

    const hide = screen.getByRole('button', { name: strings.title.hideSpoilers });
    expect(hide).toHaveAttribute('aria-pressed', 'true');
    await user.click(hide);
    expect(
      screen.getByRole('button', { name: strings.title.showSpoilers }),
    ).toHaveAttribute('aria-pressed', 'false');
  });

  it('does not blame the search when a season has no episodes', () => {
    renderWithProviders(
      panel({
        series: {
          title: 'Vinland Saga',
          seasonNumber: 1,
          episodes: [],
        },
      }),
    );

    expect(screen.getByText(strings.title.noEpisodes)).toBeInTheDocument();
    expect(screen.queryByText(strings.title.noMatchingEpisodes)).not.toBeInTheDocument();
  });

  it('clamps the episode overview and keeps the runtime on the title row', () => {
    const overview =
      'The story begins with a young boy named Gon, who aspires to become a hunter just like his father.';
    renderWithProviders(
      panel({
        series: {
          title: 'Hunter x Hunter',
          seasonNumber: 1,
          episodes: [
            {
              key: 'ep-1',
              request: {
                tmdbId: 1,
                mediaType: 'tv',
                season: 1,
                episode: 1,
                titles: ['Hunter x Hunter'],
                year: '2011',
                imdbId: null,
                runtimeMinutes: 24,
                startAtSeconds: 0,
              },
              label: '1. Departure x And x Friends',
              runtimeMinutes: 24,
              overview,
              stillPath: null,
            },
          ],
        },
      }),
    );

    expect(screen.getByText('24m')).toBeInTheDocument();
    const copy = screen.getByText(overview);
    expect(copy).toHaveClass('line-clamp-2');
    expect(copy).not.toHaveClass('block');
  });
});
