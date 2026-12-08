import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PlaybackClock } from '@/lib/playback/clock';
import { strings } from '@/lib/strings';
import type { PlayerMobileDeckProps } from './player-mobile-deck';
import { PlayerMobileDeck } from './player-mobile-deck';
import { renderWithProviders } from '@/test/render';
import type { SubtitleController } from '@/features/subtitles';

function controller(overrides: Partial<SubtitleController> = {}): SubtitleController {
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
    onlineTracks: [],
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

type DeckOverrides = Partial<Omit<PlayerMobileDeckProps, 'clock' | 'subtitles'>>;

const clock: PlaybackClock = {
  read: () => ({ current: 0, duration: 600, buffered: [] }),
  subscribe: () => () => undefined,
  isPaused: () => true,
};

function Deck(props: {
  overrides?: DeckOverrides;
  subtitles?: SubtitleController;
}): React.JSX.Element {
  const onChooseQuality = props.overrides?.onChooseQuality ?? vi.fn();
  const onChooseRate = props.overrides?.onChooseRate ?? vi.fn();
  const onSleepChange = props.overrides?.onSleepChange ?? vi.fn();

  return (
    <div>
      <PlayerMobileDeck
        clock={clock}
        active
        playing={props.overrides?.playing ?? false}
        title="1. The Copper Beeches"
        seriesTitle="The Adventures of Sherlock Holmes"
        onTogglePlay={props.overrides?.onTogglePlay ?? vi.fn()}
        onSeek={props.overrides?.onSeek ?? vi.fn()}
        onSeekBy={props.overrides?.onSeekBy ?? vi.fn()}
        onPrevious={props.overrides?.onPrevious}
        onNext={props.overrides?.onNext}
        loopA={null}
        loopB={null}
        subtitles={props.subtitles ?? controller()}
        quality={props.overrides?.quality ?? 'auto'}
        levels={
          props.overrides?.levels ?? [
            { index: 2, label: '1080p' },
            { index: 1, label: '720p' },
            { index: 0, label: '480p' },
          ]
        }
        onChooseQuality={onChooseQuality}
        audioTracks={
          props.overrides?.audioTracks ?? [
            { index: 0, label: 'English', lang: 'en' },
            { index: 1, label: 'Français', lang: 'fr' },
          ]
        }
        audioTrack={props.overrides?.audioTrack ?? 0}
        onChooseAudio={props.overrides?.onChooseAudio ?? vi.fn()}
        rate={props.overrides?.rate ?? 1}
        onChooseRate={onChooseRate}
        sleepDeadline={props.overrides?.sleepDeadline ?? null}
        sleepAtEnd={props.overrides?.sleepAtEnd ?? false}
        onSleepChange={onSleepChange}
        onSheetOpenChange={props.overrides?.onSheetOpenChange ?? vi.fn()}
      />
    </div>
  );
}

describe('PlayerMobileDeck', () => {
  it('opens the quality sheet and chooses a level', () => {
    const onChooseQuality = vi.fn();
    renderWithProviders(<Deck overrides={{ onChooseQuality }} />);

    fireEvent.click(screen.getByRole('button', { name: strings.nav.settings }));
    expect(screen.getByRole('dialog', { name: 'Playback' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /720p/ }));
    expect(onChooseQuality).toHaveBeenCalledWith(1);
  });

  it('lists embedded captions and selects one', () => {
    const subtitles = controller();
    renderWithProviders(<Deck subtitles={subtitles} />);

    fireEvent.click(screen.getByRole('button', { name: 'Subtitles: Off' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: /English/ }));

    expect(subtitles.select).toHaveBeenCalledWith('embedded-en');
  });

  it('changes speed and sleep timer for the current episode', () => {
    const onChooseRate = vi.fn();
    const onSleepChange = vi.fn();
    renderWithProviders(<Deck overrides={{ onChooseRate, onSleepChange }} />);

    fireEvent.click(screen.getByRole('button', { name: strings.nav.settings }));
    fireEvent.click(screen.getByRole('button', { name: strings.title.speed }));
    fireEvent.click(screen.getByRole('button', { name: /1\.25/ }));
    expect(onChooseRate).toHaveBeenCalledWith(1.25);

    fireEvent.click(screen.getByRole('button', { name: strings.title.sleepShort }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: '30 minutes' }));
    expect(onSleepChange).toHaveBeenCalledWith(expect.any(Number), false);
    const deadline = onSleepChange.mock.calls[0]?.[0] as number;
    expect(deadline - Date.now()).toBeGreaterThan(29 * 60_000);
  });

  it('closes the sheet with Escape', () => {
    renderWithProviders(<Deck />);

    fireEvent.click(screen.getByRole('button', { name: strings.nav.settings }));
    expect(screen.getByRole('dialog', { name: 'Playback' })).toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Playback' })).not.toBeInTheDocument();
  });

  it('switches between Tracks and Style without scrolling to the bottom', () => {
    renderWithProviders(<Deck />);

    fireEvent.click(screen.getByRole('button', { name: 'Subtitles: Off' }));
    fireEvent.click(screen.getByRole('tab', { name: strings.subtitles.style }));

    expect(screen.getByRole('group', { name: strings.subtitles.fontSize })).toBeInTheDocument();
  });

  it('resets the shared caption scroller when the view changes', () => {
    renderWithProviders(<Deck />);

    fireEvent.click(screen.getByRole('button', { name: 'Subtitles: Off' }));
    const scroll = document.querySelector<HTMLElement>('[data-caption-scroll]');
    expect(scroll).not.toBeNull();
    if (!scroll) return;
    scroll.scrollTop = 240;

    fireEvent.click(screen.getByRole('tab', { name: strings.subtitles.style }));

    expect(scroll.scrollTop).toBe(0);
  });

  it('keeps the play control as one two-state swap', () => {
    const { rerender } = renderWithProviders(<Deck overrides={{ playing: false }} />);

    expect(
      screen.getByRole('button', { name: strings.title.play }).querySelector('[data-state]'),
    ).toHaveAttribute('data-state', 'first');

    rerender(<Deck overrides={{ playing: true }} />);

    expect(
      screen.getByRole('button', { name: strings.title.pause }).querySelector('[data-state]'),
    ).toHaveAttribute('data-state', 'second');
  });

  it('pins the offset bar outside the caption scroll area', () => {
    renderWithProviders(<Deck />);

    fireEvent.click(screen.getByRole('button', { name: 'Subtitles: Off' }));

    const offset = screen.getByRole('slider', { name: strings.subtitles.offset });
    expect(offset.closest('[data-caption-scroll]')).toBeNull();

    const track = screen.getByRole('menuitemradio', { name: /English/ });
    expect(track.closest('[data-caption-scroll]')).not.toBeNull();
  });
});
