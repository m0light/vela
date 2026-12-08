import { describe, expect, it } from 'vitest';
import {
  activeCueText,
  cleanCueText,
  decodeSubtitleBytes,
  parseSubtitleBytes,
  parseSubtitleText,
} from './parse';

const SRT = `1
00:00:01,000 --> 00:00:03,500
<i>Hello</i> &amp; welcome

2
00:00:04,000 --> 00:00:06,000
Second line
continues here`;

const VTT = `WEBVTT

NOTE this is a comment

intro
00:01.000 --> 00:03.500 align:center
<v Speaker>Hello</v> world

00:04.000 --> 00:06.000
مرحبا
`;

describe('subtitle parsing', () => {
  it('parses SRT timestamps and cleans markup', () => {
    const cues = parseSubtitleText(SRT);
    expect(cues).toHaveLength(2);
    expect(cues[0]).toEqual({ start: 1, end: 3.5, text: 'Hello & welcome' });
    expect(cues[1]?.text).toBe('Second line\ncontinues here');
  });

  it('parses WebVTT, skips NOTE blocks and keeps Arabic', () => {
    const cues = parseSubtitleText(VTT);
    expect(cues).toHaveLength(2);
    expect(cues[0]).toEqual({ start: 1, end: 3.5, text: 'Hello world' });
    expect(cues[1]?.text).toBe('مرحبا');
  });

  it('rejects malformed and backwards cues', () => {
    expect(
      parseSubtitleText(`1
00:00:05,000 --> 00:00:04,000
Backwards`),
    ).toEqual([]);
    expect(parseSubtitleText('not a subtitle')).toEqual([]);
  });

  it('collapses exact duplicates', () => {
    const duplicate = `1
00:00:01,000 --> 00:00:02,000
Same

2
00:00:01,000 --> 00:00:02,000
Same`;
    expect(parseSubtitleText(duplicate)).toHaveLength(1);
  });

  it('finds every cue active at a timestamp', () => {
    const cues = parseSubtitleText(`1
00:00:01,000 --> 00:00:05,000
Upper

2
00:00:02,000 --> 00:00:03,000
Lower`);
    expect(activeCueText(cues, 2.5)).toBe('Upper\nLower');
    expect(activeCueText(cues, 4.5)).toBe('Upper');
    expect(activeCueText(cues, 9)).toBe('');
  });

  it('holds the previous line across the short gaps common in subtitle files', () => {
    const cues = parseSubtitleText(`1
00:00:01,000 --> 00:00:02,000
First

2
00:00:02,083 --> 00:00:03,000
Second`);
    expect(activeCueText(cues, 2.04)).toBe('First');
    expect(activeCueText(cues, 2.1)).toBe('Second');
    expect(activeCueText(cues, 3.1)).toBe('Second');
    expect(activeCueText(cues, 3.2)).toBe('');
  });

  it('strips ASS tags and resolves numeric entities', () => {
    expect(cleanCueText('{\\an8}Fish &#38; chips<br>line two')).toBe('Fish & chips\nline two');
  });

  it('prefers the legacy code page that matches the track language', () => {
    const bytes = new Uint8Array([0xc7]);
    expect(decodeSubtitleBytes(bytes, 'en')).toBe('Ç');
    expect(decodeSubtitleBytes(bytes, 'ar')).toBe('ا');
  });

  it('decodes UTF-8 BOM and UTF-16LE bytes', () => {
    const text = '1\n00:00:01,000 --> 00:00:02,000\nمرحبا';
    const utf8 = new TextEncoder().encode(text);
    const withBom = new Uint8Array(utf8.length + 3);
    withBom.set([0xef, 0xbb, 0xbf]);
    withBom.set(utf8, 3);
    expect(decodeSubtitleBytes(withBom)).toBe(text);
    expect(parseSubtitleBytes(withBom)).toHaveLength(1);

    const utf16 = new Uint8Array(2 + text.length * 2);
    utf16.set([0xff, 0xfe]);
    for (let index = 0; index < text.length; index += 1) {
      const code = text.charCodeAt(index);
      utf16[2 + index * 2] = code & 0xff;
      utf16[3 + index * 2] = code >> 8;
    }
    expect(decodeSubtitleBytes(utf16)).toBe(text);
  });

  it('detects UTF-16LE without a BOM', () => {
    const text = '1\n00:00:01,000 --> 00:00:02,000\nHello';
    const bytes = new Uint8Array(text.length * 2);
    for (let index = 0; index < text.length; index += 1) {
      const code = text.charCodeAt(index);
      bytes[index * 2] = code & 0xff;
      bytes[index * 2 + 1] = code >> 8;
    }
    expect(decodeSubtitleBytes(bytes)).toBe(text);
    expect(parseSubtitleBytes(bytes)).toHaveLength(1);
  });
});
