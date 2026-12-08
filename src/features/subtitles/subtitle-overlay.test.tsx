import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { PlaybackClock } from '@/lib/playback/clock';
import type { SubtitleCue } from '@/lib/subtitles';
import { createTestPlatform, renderWithProviders } from '@/test/render';
import { SubtitleOverlay } from './subtitle-overlay';
import type { OnlineSubtitleTrack } from './types';

const clock: PlaybackClock = {
  read: () => ({ current: 2, duration: 60, buffered: [] }),
  subscribe: () => () => undefined,
  isPaused: () => true,
};

const track: OnlineSubtitleTrack = {
  id: 'online-1',
  source: 'opensubtitles',
  provider: 'opensubtitles',
  fileId: 1,
  language: 'en',
  label: 'English',
  release: null,
  hearingImpaired: false,
  downloadCount: 1,
  format: 'srt',
};

const cues: SubtitleCue[] = [{ start: 0, end: 5, text: 'Hello there' }];

describe('SubtitleOverlay appearance presets', () => {
  it('renders the saved size, position, and background', async () => {
    const platform = createTestPlatform();
    await platform.db.settings.setMany({
      subtitleSize: '"large"',
      subtitlePosition: '"middle"',
      subtitleBackground: '"solid"',
    });

    renderWithProviders(
      <SubtitleOverlay clock={clock} track={track} cues={cues} offsetMs={0} visible />,
      { platform },
    );

    const text = await screen.findByText('Hello there');
    await waitFor(() => {
      expect(text.style.fontSize).toBe('clamp(22px, 3.6vh, 44px)');
      expect(text.style.backgroundColor).toBe('var(--media-scrim-heavy)');
      expect(text.parentElement?.style.bottom).toBe('clamp(88px, 21vh, 260px)');
    });
  });

  it('adds the mobile chrome lift to the position preset', async () => {
    renderWithProviders(
      <SubtitleOverlay
        clock={clock}
        track={track}
        cues={cues}
        offsetMs={0}
        visible
        liftPx={156}
      />,
    );

    const text = await screen.findByText('Hello there');
    expect(text.parentElement?.style.bottom).toBe('calc(156px + clamp(24px, 5.5vh, 72px))');
  });
});
