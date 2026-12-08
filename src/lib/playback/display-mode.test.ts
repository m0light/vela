import { describe, expect, it } from 'vitest';
import {
  displayModeObjectFit,
  nextDisplayMode,
  playerDisplayModeLabel,
  type PlayerDisplayMode,
} from './display-mode';

describe('player display modes', () => {
  it('cycles fit → fill → zoom → fit', () => {
    expect(nextDisplayMode('fit')).toBe('fill');
    expect(nextDisplayMode('fill')).toBe('zoom');
    expect(nextDisplayMode('zoom')).toBe('fit');
  });

  it('maps each mode to a distinct object-fit value', () => {
    const modes: PlayerDisplayMode[] = ['fit', 'fill', 'zoom'];
    expect(modes.map(displayModeObjectFit)).toEqual(['contain', 'fill', 'cover']);
  });

  it('labels every mode', () => {
    expect(playerDisplayModeLabel('fit')).not.toBe('');
    expect(playerDisplayModeLabel('fill')).not.toBe('');
    expect(playerDisplayModeLabel('zoom')).not.toBe('');
  });
});
