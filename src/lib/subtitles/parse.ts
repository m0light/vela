import type { SubtitleCue } from './types';

/**
 * Subtitle decoding and parsing. External files are usually SRT, but the
 * OpenSubtitles API can return WebVTT and older uploads may use a legacy
 * Arabic code page, so both formats and encodings are handled here.
 */

const TIMESTAMP = /^(?:(\d{1,3}):)?(\d{1,2}):(\d{1,2})(?:[.,](\d{1,3}))?$/;
const BLOCK_HEADER = /^(?:NOTE|STYLE|REGION)\b/i;

function decodeEntity(match: string, value: string): string {
  const codePoint = Number(value);
  if (!Number.isInteger(codePoint) || codePoint < 0 || codePoint > 0x10ffff) return match;
  try {
    return String.fromCodePoint(codePoint);
  } catch {
    return match;
  }
}

/** Removes WebVTT/ASS markup and resolves the entities found in subtitle files. */
export function cleanCueText(value: string): string {
  return value
    .replace(/\{\\[^}]*\}/g, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#x([0-9a-f]+);/gi, (match, code: string) =>
      decodeEntity(match, String(parseInt(code, 16))),
    )
    .replace(/&#(\d+);/g, (match, code: string) => decodeEntity(match, code))
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .replace(/^\n+|\n+$/g, '')
    .trim();
}

function parseTimestamp(value: string): number | null {
  const cleaned = value.trim().split(/\s+/)[0] ?? '';
  const match = TIMESTAMP.exec(cleaned);
  if (!match) return null;

  const hours = match[1] ? Number(match[1]) : 0;
  const minutes = Number(match[2]);
  const seconds = Number(match[3]);
  const fraction = match[4] ? Number(match[4].padEnd(3, '0').slice(0, 3)) / 1000 : 0;
  if (minutes > 59 || seconds > 59) return null;
  return hours * 3600 + minutes * 60 + seconds + fraction;
}

function parseTiming(line: string): { start: number; end: number } | null {
  const separator = line.indexOf('-->');
  if (separator === -1) return null;

  const left = line.slice(0, separator);
  const right = line.slice(separator + 3);
  const start = parseTimestamp(left);
  const end = parseTimestamp(right);
  if (start === null || end === null || end <= start) return null;
  return { start, end };
}

/**
 * Accepts both SRT (`00:00:01,000`) and WebVTT (`00:01.000`) timing lines.
 * Cues are sorted and exact duplicates are collapsed.
 */
export function parseSubtitleText(input: string): SubtitleCue[] {
  if (!input.trim()) return [];

  const text = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const blocks = text.split(/\n{2,}/);
  const cues: SubtitleCue[] = [];
  const seen = new Set<string>();

  for (const block of blocks) {
    const trimmed = block.trim();
    if (!trimmed || BLOCK_HEADER.test(trimmed)) continue;

    const lines = block.split('\n');
    const timingIndex = lines.findIndex((line) => line.includes('-->'));
    if (timingIndex === -1) continue;

    const timing = parseTiming(lines[timingIndex] ?? '');
    if (!timing) continue;

    const cueText = cleanCueText(lines.slice(timingIndex + 1).join('\n'));
    if (!cueText) continue;

    const key = `${timing.start}:${timing.end}:${cueText}`;
    if (seen.has(key)) continue;
    seen.add(key);
    cues.push({ start: timing.start, end: timing.end, text: cueText });
  }

  cues.sort((a, b) => a.start - b.start || a.end - b.end);
  return cues;
}

function hasBom(bytes: Uint8Array, ...prefix: number[]): boolean {
  return prefix.every((value, index) => bytes[index] === value);
}

/**
 * UTF-16 without a BOM is still common. ASCII text encoded as UTF-16 has a NUL
 * in every other byte, and Node's UTF-8 decoder accepts those NULs, producing
 * text that no cue parser can read. Detect that pattern before UTF-8.
 */
function detectUtf16WithoutBom(bytes: Uint8Array): 'utf-16le' | 'utf-16be' | null {
  if (bytes.byteLength < 4) return null;
  const sample = Math.min(bytes.byteLength, 512) & ~1;
  let zeroEven = 0;
  let zeroOdd = 0;
  let pairs = 0;

  for (let index = 0; index + 1 < sample; index += 2) {
    pairs += 1;
    if (bytes[index] === 0) zeroEven += 1;
    if (bytes[index + 1] === 0) zeroOdd += 1;
  }

  if (pairs === 0) return null;
  if (zeroOdd > pairs * 0.6 && zeroOdd > zeroEven * 3) return 'utf-16le';
  if (zeroEven > pairs * 0.6 && zeroEven > zeroOdd * 3) return 'utf-16be';
  return null;
}

/**
 * UTF-8 first, then the likely legacy code page for the track language.
 * English files are usually Windows-1252; Arabic uploads often use
 * Windows-1256. The fallback order avoids turning accents into Arabic glyphs.
 */
export function decodeSubtitleBytes(bytes: Uint8Array, language?: string): string {
  if (bytes.byteLength === 0) return '';

  try {
    if (hasBom(bytes, 0xef, 0xbb, 0xbf)) {
      return new TextDecoder('utf-8').decode(bytes.subarray(3));
    }
    if (hasBom(bytes, 0xff, 0xfe)) {
      return new TextDecoder('utf-16le').decode(bytes.subarray(2));
    }
    if (hasBom(bytes, 0xfe, 0xff)) {
      return new TextDecoder('utf-16be').decode(bytes.subarray(2));
    }
  } catch {
    // Fall through to the heuristic decoders below.
  }

  const utf16 = detectUtf16WithoutBom(bytes);
  if (utf16) {
    try {
      return new TextDecoder(utf16).decode(bytes);
    } catch {
      // Fall through to UTF-8/legacy decoding.
    }
  }

  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    // Not valid UTF-8; try legacy code pages.
  }

  const encodings =
    language === 'ar' ? ['windows-1256', 'windows-1252'] : ['windows-1252', 'windows-1256'];
  for (const encoding of encodings) {
    try {
      return new TextDecoder(encoding).decode(bytes);
    } catch {
      // The runtime does not know this encoding; try the next one.
    }
  }

  return new TextDecoder().decode(bytes);
}

export function parseSubtitleBytes(bytes: Uint8Array, language?: string): SubtitleCue[] {
  return parseSubtitleText(decodeSubtitleBytes(bytes, language));
}

/**
 * Many subtitle files leave a small authoring gap (often ~80 ms) between
 * consecutive cues. The overlay samples cue times periodically, so clearing on
 * that gap makes the line flicker off for a frame. Hold the previous cue very
 * briefly instead.
 */
export const SUBTITLE_CUE_GAP_GRACE_SECONDS = 0.15;

/** All cues active at `timeSeconds`, in file order. */
export function activeCueText(cues: readonly SubtitleCue[], timeSeconds: number): string {
  if (!Number.isFinite(timeSeconds) || cues.length === 0) return '';

  const parts: string[] = [];
  let lastEnded: SubtitleCue | null = null;

  for (const cue of cues) {
    // Both parsers keep cues sorted by start time.
    if (cue.start > timeSeconds) break;
    if (timeSeconds < cue.end) {
      parts.push(cue.text);
    } else if (!lastEnded || cue.end > lastEnded.end) {
      lastEnded = cue;
    }
  }

  if (parts.length > 0) return parts.join('\n');
  if (lastEnded && timeSeconds - lastEnded.end <= SUBTITLE_CUE_GAP_GRACE_SECONDS) {
    return lastEnded.text;
  }
  return '';
}
