import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { SubtitleController } from '@/features/subtitles';
import { strings } from '@/lib/strings';
import { renderWithProviders } from '@/test/render';
import { PlayerSubtitlesPanel } from './player-subtitles-panel';

function controller(overrides: Partial<SubtitleController> = {}): SubtitleController {
  const onlineTracks = Array.from({ length: 20 }, (_, index) => ({
    id: `online-${index + 1}`,
    source: 'opensubtitles' as const,
    provider: 'opensubtitles' as const,
    fileId: index + 1,
    language: index === 19 ? 'ar' : 'en',
    label: index === 19 ? 'Arabic subtitle 20' : `English subtitle ${index + 1}`,
    release: index === 19 ? 'Arabic subtitle 20' : `release-${index + 1}`,
    hearingImpaired: false,
    downloadCount: 1000 - index,
    format: 'srt',
  }));

  return {
    embeddedTracks: [
      {
        id: 'embedded-en',
        source: 'embedded',
        language: 'en',
        label: 'English',
        embeddedIndex: 0,
        forced: false,
        textTrack: null,
      },
    ],
    onlineTracks,
    activeTrack: null,
    activeCues: null,
    status: 'ready',
    searchError: null,
    selectError: null,
    loadingTrackId: null,
    offsetMs: 0,
    syncedTrackIds: [],
    syncNotice: null,
    setOffsetMs: vi.fn(),
    nudgeOffsetMs: vi.fn(),
    syncAt: vi.fn(),
    rejectActiveTrack: vi.fn(),
    select: vi.fn().mockResolvedValue(undefined),
    retry: vi.fn(),
    ...overrides,
  };
}

function panel(subtitles: SubtitleController) {
  return (
    <PlayerSubtitlesPanel
      controller={subtitles}
      open
      onOpenChange={() => undefined}
      onSync={vi.fn()}
    />
  );
}

describe('PlayerSubtitlesPanel', () => {
  it('keeps the offset controls outside the track scroll with 20 tracks', () => {
    renderWithProviders(panel(controller()));

    expect(screen.getByText('Arabic subtitle 20')).toBeInTheDocument();
    const offset = screen.getByRole('slider', { name: strings.subtitles.offset });
    expect(offset).toBeInTheDocument();
    expect(offset.closest('[data-subtitle-scroll]')).toBeNull();
  });

  it('keeps the offset footer on the Style tab', async () => {
    const user = userEvent.setup();
    renderWithProviders(panel(controller()));

    await user.click(screen.getByRole('tab', { name: 'Style' }));

    expect(screen.getByRole('group', { name: strings.subtitles.fontSize })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: strings.subtitles.position })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: strings.subtitles.background })).toBeInTheDocument();
    expect(screen.getByRole('slider', { name: strings.subtitles.offset })).toBeInTheDocument();
  });

  it('stores the chosen size, position, and background', async () => {
    const user = userEvent.setup();
    const { platform } = renderWithProviders(panel(controller()));

    await user.click(screen.getByRole('tab', { name: strings.subtitles.style }));
    await user.click(screen.getByRole('button', { name: strings.subtitles.sizes.large }));
    await user.click(screen.getByRole('button', { name: strings.subtitles.positions.middle }));
    await user.click(screen.getByRole('button', { name: strings.subtitles.backgrounds.solid }));

    await waitFor(async () => {
      expect(await platform.db.settings.get('subtitleSize')).toBe('"large"');
      expect(await platform.db.settings.get('subtitlePosition')).toBe('"middle"');
      expect(await platform.db.settings.get('subtitleBackground')).toBe('"solid"');
    });
  });

  it('nudges the offset by 0.1 s and 0.5 s', () => {
    const subtitles = controller();
    renderWithProviders(panel(subtitles));

    fireEvent.click(screen.getByRole('button', { name: '−0.5 s' }));
    fireEvent.click(screen.getByRole('button', { name: '−0.1 s' }));
    fireEvent.click(screen.getByRole('button', { name: '+0.1 s' }));
    fireEvent.click(screen.getByRole('button', { name: '+0.5 s' }));

    expect(subtitles.nudgeOffsetMs).toHaveBeenNthCalledWith(1, -500);
    expect(subtitles.nudgeOffsetMs).toHaveBeenNthCalledWith(2, -100);
    expect(subtitles.nudgeOffsetMs).toHaveBeenNthCalledWith(3, 100);
    expect(subtitles.nudgeOffsetMs).toHaveBeenNthCalledWith(4, 500);
  });

  it('does not repeat the saved-for-this-file note in the offset footer', () => {
    const base = controller();
    renderWithProviders(
      panel(
        controller({
          activeTrack: base.onlineTracks[0] ?? null,
          syncedTrackIds: ['online-1'],
        }),
      ),
    );

    expect(screen.queryByText('Saved for this file')).not.toBeInTheDocument();
  });

  it('selects and clears tracks', () => {
    const subtitles = controller();
    renderWithProviders(panel(subtitles));

    fireEvent.click(screen.getByText('Arabic subtitle 20'));
    expect(subtitles.select).toHaveBeenCalledWith('online-20');

    fireEvent.click(screen.getByRole('button', { name: new RegExp(strings.subtitles.off) }));
    expect(subtitles.select).toHaveBeenCalledWith(null);
  });

  it('uses the segmented Tracks and Style tabs', () => {
    renderWithProviders(panel(controller()));

    expect(screen.getByRole('tab', { name: 'Tracks' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Style' })).toBeInTheDocument();
  });
});
