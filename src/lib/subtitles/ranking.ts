import { subtitleLanguageRank } from './languages';

/**
 * Ranking is a source-selection aid, never a timing correction. A subtitle
 * file's release string is the best signal the providers give us: a file whose
 * release contains the title and year is more likely to be cut for this video
 * than a generic high-download file. The actual offset still comes from the
 * viewer or a saved sync profile.
 */
export interface RankableSubtitleTrack {
  id: string;
  language: string;
  release: string | null;
  downloadCount: number;
  hearingImpaired: boolean;
}

export interface SubtitleRankingContext {
  titles: readonly string[];
  year: string | null;
}

const TITLE_STOP_WORDS = new Set(['the', 'a', 'an', 'and', 'of', 'to', 'in', 'on', 'for']);

function normalizeReleaseText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** How much of the title appears in the release name, from 0 to 1. */
function titleOverlap(release: string, titles: readonly string[]): number {
  const releaseTokens = new Set(release.split(' ').filter(Boolean));
  let best = 0;
  for (const title of titles) {
    const tokens = normalizeReleaseText(title)
      .split(' ')
      .filter((token) => token.length > 2 && !TITLE_STOP_WORDS.has(token));
    if (tokens.length === 0) continue;
    const hits = tokens.filter((token) => releaseTokens.has(token)).length;
    best = Math.max(best, hits / tokens.length);
  }
  return best;
}

function scoreTrack(track: RankableSubtitleTrack, context: SubtitleRankingContext): number {
  let score = 0;

  if (track.release) {
    const release = normalizeReleaseText(track.release);
    score += 20;
    if (context.year && release.split(' ').includes(context.year)) score += 60;
    score += Math.round(titleOverlap(release, context.titles) * 80);
  }

  // Downloads are a tiebreaker, not the primary signal; otherwise the most
  // popular file for another release always wins.
  score += Math.round(Math.log10(track.downloadCount + 1) * 10);
  if (!track.hearingImpaired) score += 2;
  return score;
}

/**
 * Arabic first, English second, then release confidence and downloads. The
 * order is stable for the life of the search: picking a file changes the
 * selected mark, never the row's position. The automatic picker applies the
 * viewer's saved preference separately.
 */
export function rankOnlineTracks<T extends RankableSubtitleTrack>(
  tracks: readonly T[],
  context: SubtitleRankingContext,
): T[] {
  const scored = tracks.map((track, index) => ({
    track,
    index,
    score: scoreTrack(track, context),
  }));

  return scored
    .sort(
      (a, b) =>
        subtitleLanguageRank(a.track.language) - subtitleLanguageRank(b.track.language) ||
        b.score - a.score ||
        a.index - b.index,
    )
    .map((entry) => entry.track);
}
