import { describe, expect, it } from 'vitest';
import { parseSubtitleBytesAsync } from './parse-async';

const SRT = new TextEncoder().encode(
  '1\n00:00:01,000 --> 00:00:02,500\nHello <i>there</i> &amp; welcome\n',
);

describe('parseSubtitleBytesAsync', () => {
  it('returns the same cues as the synchronous parser', async () => {
    const cues = await parseSubtitleBytesAsync(SRT);
    expect(cues).toEqual([{ start: 1, end: 2.5, text: 'Hello there & welcome' }]);
  });
});
