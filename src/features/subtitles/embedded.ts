import type Hls from 'hls.js';
import {
  cleanCueText,
  normalizeSubtitleLanguage,
  sortBySubtitleLanguage,
  SUBTITLE_CUE_GAP_GRACE_SECONDS,
} from '@/lib/subtitles';
import { strings } from '@/lib/strings';
import type { EmbeddedSubtitleTrack } from './types';

/** User-facing language name, or the raw tag when it is not one of the two priorities. */
export function subtitleLanguageLabel(language: string): string {
  const normalized = normalizeSubtitleLanguage(language);
  if (normalized === 'ar') return strings.subtitles.languageArabic;
  if (normalized === 'en') return strings.subtitles.languageEnglish;
  const raw = language.trim();
  return raw ? raw.toUpperCase() : strings.subtitles.unknownLanguage;
}

/** hls.js uses `forced` as a TextTrack kind on Apple platforms, which is not in the DOM lib type. */
export function isSubtitleTextTrack(track: TextTrack): boolean {
  const kind = String(track.kind);
  return kind === 'subtitles' || kind === 'captions' || kind === 'forced';
}

function subtitleTextTracks(video: HTMLVideoElement | null): TextTrack[] {
  if (!video) return [];
  return Array.from(video.textTracks).filter(isSubtitleTextTrack);
}

function findTextTrack(
  tracks: readonly TextTrack[],
  index: number,
  language: string,
  label: string,
): TextTrack | null {
  const exact = tracks.find(
    (track) =>
      language &&
      normalizeSubtitleLanguage(track.language) === language &&
      label &&
      track.label === label,
  );
  if (exact) return exact;

  const byLanguage = tracks.find(
    (track) => language && normalizeSubtitleLanguage(track.language) === language,
  );
  if (byLanguage) return byLanguage;

  return tracks[index] ?? null;
}

function embeddedId(used: Set<string>, language: string, label: string, forced: boolean): string {
  const slug = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
  const base = `embedded:${language || 'und'}:${slug || 'track'}:${forced ? 'f' : 'n'}`;
  let id = base;
  let suffix = 2;
  while (used.has(id)) {
    id = `${base}#${suffix}`;
    suffix += 1;
  }
  used.add(id);
  return id;
}

/**
 * Reads the subtitle tracks that belong to the current video. HLS.js creates
 * native TextTracks for its subtitle renditions; native HLS exposes them on
 * `video.textTracks`. Both are mapped to the same stable shape.
 */
export function readEmbeddedTracks(
  video: HTMLVideoElement | null,
  hls: Hls | null,
): EmbeddedSubtitleTrack[] {
  const hlsTracks = hls?.subtitleTracks ?? [];
  if (hlsTracks.length) {
    const textTracks = subtitleTextTracks(video);
    const used = new Set<string>();
    return sortBySubtitleLanguage(
      hlsTracks.map((track, index) => {
        const language =
          normalizeSubtitleLanguage(track.lang) || normalizeSubtitleLanguage(track.name);
        const label = track.name?.trim() || subtitleLanguageLabel(language);
        const forced = track.forced === true;
        return {
          id: embeddedId(used, language, label, forced),
          source: 'embedded' as const,
          language,
          label,
          embeddedIndex: index,
          forced,
          textTrack: findTextTrack(textTracks, index, language, track.name ?? ''),
        };
      }),
    );
  }

  const tracks = subtitleTextTracks(video);
  const used = new Set<string>();
  return sortBySubtitleLanguage(
    tracks.map((track, index) => {
      const language =
        normalizeSubtitleLanguage(track.language) || normalizeSubtitleLanguage(track.label);
      const label = track.label?.trim() || subtitleLanguageLabel(language);
      const forced = /forced/i.test(track.label ?? '') || String(track.kind) === 'forced';
      return {
        id: embeddedId(used, language, label, forced),
        source: 'embedded' as const,
        language,
        label,
        embeddedIndex: index,
        forced,
        textTrack: track,
      };
    }),
  );
}

/**
 * Active cues from an embedded TextTrack, using the same plain-text cleanup as
 * SRT.
 *
 * The overlay samples this every 80 ms. Cleaning the text of *every cue that
 * has already ended* on every sample made a late-film scan O(n) regex work per
 * sample — measurable main-thread time on a phone. Only the cues that are
 * actually rendered (or the single most recent one for the gap grace) need
 * cleaning; everything else is a numeric comparison.
 */
export function activeTextTrackCueText(track: TextTrack | null, timeSeconds: number): string {
  if (!track?.cues || !Number.isFinite(timeSeconds)) return '';

  const parts: string[] = [];
  let lastEndedRaw = '';
  let lastEndedAt = Number.NEGATIVE_INFINITY;
  const graceStart = timeSeconds - SUBTITLE_CUE_GAP_GRACE_SECONDS;

  for (let index = 0; index < track.cues.length; index += 1) {
    const cue = track.cues[index];
    if (!cue) continue;
    // `TextTrackCueList` is ordered by start time, so nothing after this cue
    // can be active.
    if (cue.startTime > timeSeconds) break;

    const rawText =
      'text' in cue && typeof (cue as { text?: unknown }).text === 'string'
        ? (cue as { text: string }).text
        : '';

    if (timeSeconds < cue.endTime) {
      const text = cleanCueText(rawText);
      if (text) parts.push(text);
    } else if (cue.endTime > lastEndedAt) {
      lastEndedRaw = rawText;
      lastEndedAt = cue.endTime;
    }
  }

  if (parts.length > 0) return parts.join('\n');
  if (lastEndedRaw && lastEndedAt >= graceStart) return cleanCueText(lastEndedRaw);
  return '';
}
