import { describe, expect, it } from 'vitest';
import { strings } from '@/lib/strings';
import { sourceDisplay } from './player-source';

describe('sourceDisplay', () => {
  it('names the pinned server and reports a different playing lane', () => {
    expect(
      sourceDisplay({ phase: 'playing', laneProvider: 'vidy.st', preferredServer: 'vidsrc.pm' }),
    ).toMatchObject({
      label: 'Wraith',
      detail: strings.title.playingFrom.replace('{server}', 'Wattson'),
      state: 'playing',
    });
  });

  it('names the playing lane under auto', () => {
    expect(
      sourceDisplay({ phase: 'playing', laneProvider: 'vidy.st', preferredServer: 'auto' }),
    ).toMatchObject({ label: 'Wattson', detail: null, state: 'playing' });
  });

  it('names the pinned slot while connecting', () => {
    expect(
      sourceDisplay({ phase: 'resolving', laneProvider: null, preferredServer: 'vidsrc.pm' }),
    ).toMatchObject({ label: 'Wraith', state: 'connecting' });
  });

  it('says it is choosing under auto', () => {
    expect(
      sourceDisplay({ phase: 'resolving', laneProvider: null, preferredServer: 'auto' }),
    ).toMatchObject({ label: strings.title.sourceChoosing, state: 'connecting' });
  });

  it('uses generic failure copy under auto', () => {
    expect(
      sourceDisplay({ phase: 'fallback', laneProvider: null, preferredServer: 'auto' }),
    ).toMatchObject({ label: strings.title.noSourceWorked, state: 'failed' });
  });

  it('names the pinned source when it fails', () => {
    expect(
      sourceDisplay({ phase: 'fallback', laneProvider: null, preferredServer: 'vidsrc.pm' }),
    ).toMatchObject({
      label: 'Wraith',
      detail: strings.title.sourceUnavailable,
      state: 'failed',
    });
  });
});
