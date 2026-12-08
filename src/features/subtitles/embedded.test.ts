import { describe, expect, it } from 'vitest';
import type Hls from 'hls.js';
import { activeTextTrackCueText, readEmbeddedTracks, subtitleLanguageLabel } from './embedded';

function textTrack(language: string, label: string, kind = 'subtitles'): TextTrack {
  return { language, label, kind } as unknown as TextTrack;
}

function videoWith(tracks: TextTrack[]): HTMLVideoElement {
  return { textTracks: tracks } as unknown as HTMLVideoElement;
}

describe('embedded subtitle tracks', () => {
  it('reads native tracks and puts Arabic before English', () => {
    const tracks = readEmbeddedTracks(
      videoWith([textTrack('en', 'English'), textTrack('ar', 'Arabic')]),
      null,
    );
    expect(tracks.map((track) => track.language)).toEqual(['ar', 'en']);
    expect(tracks[0]?.textTrack?.language).toBe('ar');
  });

  it('reads HLS subtitle renditions and keeps forced metadata', () => {
    const hls = {
      subtitleTracks: [
        { name: 'English', lang: 'en', forced: false },
        { name: 'Arabic', lang: 'ar', forced: true },
      ],
    } as unknown as Hls;
    const tracks = readEmbeddedTracks(
      videoWith([textTrack('en', 'English'), textTrack('ar', 'Arabic')]),
      hls,
    );
    expect(tracks.map((track) => track.language)).toEqual(['ar', 'en']);
    expect(tracks[0]?.forced).toBe(true);
    expect(tracks[0]?.embeddedIndex).toBe(1);
    expect(tracks[0]?.textTrack?.language).toBe('ar');
  });

  it('includes Apple forced TextTracks and maps by language/label', () => {
    const forced = textTrack('ar', 'Arabic', 'forced');
    const tracks = readEmbeddedTracks(videoWith([textTrack('en', 'English'), forced]), null);
    expect(tracks.map((track) => track.textTrack)).toContain(forced);
    expect(tracks.find((track) => track.language === 'ar')?.forced).toBe(true);
  });

  it('has readable fallback labels', () => {
    expect(subtitleLanguageLabel('ar')).toBe('Arabic');
    expect(subtitleLanguageLabel('en')).toBe('English');
    expect(subtitleLanguageLabel('fr')).toBe('FR');
    expect(subtitleLanguageLabel('')).toBe('Unknown language');
  });

  it('reads active cues from a TextTrack with cleanup', () => {
    const track = {
      cues: [
        { startTime: 1, endTime: 3, text: '<i>Hello</i>' },
        { startTime: 2, endTime: 4, text: 'مرحبا' },
      ],
    } as unknown as TextTrack;
    expect(activeTextTrackCueText(track, 2.5)).toBe('Hello\nمرحبا');
    expect(activeTextTrackCueText(track, 5)).toBe('');
    expect(activeTextTrackCueText(null, 2)).toBe('');
  });

  it('holds a just-ended embedded cue across a short gap', () => {
    const track = {
      cues: [
        { startTime: 1, endTime: 2, text: 'First' },
        { startTime: 2.083, endTime: 3, text: 'Second' },
      ],
    } as unknown as TextTrack;
    expect(activeTextTrackCueText(track, 2.04)).toBe('First');
    expect(activeTextTrackCueText(track, 2.1)).toBe('Second');
    expect(activeTextTrackCueText(track, 3.2)).toBe('');
  });
});
