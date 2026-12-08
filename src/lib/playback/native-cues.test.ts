import { describe, expect, it } from 'vitest';
import { activeNativeCueText, type NativeCueInterval } from './native-cues';

const interval = (start: number, end: number, text: string): NativeCueInterval => ({
  start,
  end,
  text,
});

describe('activeNativeCueText', () => {
  it('returns the cue whose interval covers the time', () => {
    const cues = [interval(1, 3, 'first'), interval(4, 6, 'second')];
    expect(activeNativeCueText(cues, 0.5)).toBe('');
    expect(activeNativeCueText(cues, 2)).toBe('first');
    expect(activeNativeCueText(cues, 5)).toBe('second');
    expect(activeNativeCueText(cues, 7)).toBe('');
  });

  it('keeps the last line through the engine gap so cues do not flicker', () => {
    const cues = [interval(1, 3, 'first'), interval(3.1, 5, 'second')];
    expect(activeNativeCueText(cues, 3.05)).toBe('first');
  });

  it('joins simultaneous cues', () => {
    const cues = [interval(1, 5, 'top'), interval(2, 4, 'bottom')];
    expect(activeNativeCueText(cues, 3)).toBe('top\nbottom');
  });

  it('treats a cue still open at the end of the array as active', () => {
    const cues = [interval(10, Number.POSITIVE_INFINITY, 'live')];
    expect(activeNativeCueText(cues, 30)).toBe('live');
  });
});
