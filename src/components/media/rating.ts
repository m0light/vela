import type { ImdbRatingValue } from '@/lib/api/imdb/types';
import { appLocale } from '@/lib/i18n';
import { strings } from '@/lib/strings';
import type { MediaSummary } from '@/lib/types';

export interface DisplayRating {
  value: number;
  votes: number;
  label: string;
  source: 'imdb' | 'tmdb' | 'anilist';
}

const voteFormatters = new Map<string, Intl.NumberFormat>();

function compactVotes(): Intl.NumberFormat {
  const locale = appLocale();
  let formatter = voteFormatters.get(locale);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, {
      notation: 'compact',
      maximumFractionDigits: 1,
    });
    voteFormatters.set(locale, formatter);
  }
  return formatter;
}

/** IMDb-style vote display: 62K, 2.3M, 1.5B. */
export function formatVotes(votes: number): string {
  return compactVotes().format(votes);
}

/**
 * Prefer the real IMDb rating when the optional layer has it; otherwise show
 * TMDB's own rating and label it honestly.
 */
export function displayRating(
  item: MediaSummary,
  fetched?: ImdbRatingValue | null,
): DisplayRating | null {
  if (typeof item.anilistScore === 'number' && item.anilistScore > 0) {
    return {
      value: item.anilistScore / 10,
      votes: 0,
      label: strings.title.anilist,
      source: 'anilist',
    };
  }

  const imdb = item.imdbRating && item.imdbRating > 0 ? item.imdbRating : fetched?.rating;
  if (imdb && imdb > 0) {
    return {
      value: imdb,
      votes: item.imdbVoteCount ?? fetched?.votes ?? 0,
      label: strings.title.imdb,
      source: 'imdb',
    };
  }

  if (item.voteAverage > 0) {
    return {
      value: item.voteAverage,
      votes: item.voteCount,
      label: strings.title.tmdb,
      source: 'tmdb',
    };
  }

  return null;
}
