/**
 * Title matching shared by catalog-backed providers.
 *
 * Anime catalogs name seasons inconsistently: TMDB says "Season 2", a catalog
 * may say "2nd Season", "Part 2" or name the arc instead. These helpers fold
 * those spellings down to a comparable base title and read the season marker a
 * catalog title advertises.
 */

/** Lowercase, fold accents and strip punctuation so title variants compare. */
export function cleanTitle(value: string): string {
  return (
    value
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/&/g, ' and ')
      .replace(/['’`]/g, '')
      // Keep every script's letters, digits and combining marks: NFKD splits
      // Japanese dakuten into a mark, and localized metadata (Arabic, Japanese,
      // Cyrillic) must still compare with a catalog's native title.
      .replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .normalize('NFC')
  );
}

export function normalizedTitle(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ')
    .replace(/['’`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const FINAL_SEASON = /\b(?:the\s+)?final\s+season\b/g;
const SEASON_WORDS =
  /\b(?:season|part|cour)\s*(?:\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)\b/g;
const ORDINAL_SEASON = /\b\d{1,2}(?:st|nd|rd|th)\s+season\b/g;
const ROMAN_SEASON = /\s+(?:ii|iii|iv|v|vi|vii|viii)$/;
const TRAILING_SEASON_NUMBER = /\s+\d{1,2}(?=\s*:|$)/g;

/**
 * Drops the wording that distinguishes one season from another, leaving the
 * franchise title. "Final Season" is included because catalogs split the last
 * season into parts and the parts share the base title.
 */
export function stripSeasonMarkers(value: string): string {
  const stripped = normalizedTitle(value)
    .replace(FINAL_SEASON, ' ')
    .replace(SEASON_WORDS, ' ')
    .replace(ORDINAL_SEASON, ' ')
    .replace(ROMAN_SEASON, ' ')
    .replace(TRAILING_SEASON_NUMBER, ' ')
    .replace(/\b(?:tv|uncensored|dub|sub)\b/g, ' ');
  return cleanTitle(stripped);
}

const WORD_NUMBERS: Readonly<Record<string, number>> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};

const ROMAN_NUMBERS: Readonly<Record<string, number>> = {
  ii: 2,
  iii: 3,
  iv: 4,
  v: 5,
  vi: 6,
  vii: 7,
  viii: 8,
};

/** Reads the season number a catalog title advertises, if any. */
export function seasonFromTitle(value: string): number | null {
  const title = normalizedTitle(value);
  const word = /\b(?:season|part|cour)\s+(one|two|three|four|five|six|seven|eight|nine|ten)\b/.exec(
    title,
  );
  if (word?.[1]) return WORD_NUMBERS[word[1]] ?? null;

  // "Jujutsu Kaisen 3rd Season: The Culling Game Part 1" advertises season 3,
  // but the generic part match below would read the trailing "Part 1" first.
  const ordinal = /\b(\d{1,2})(?:st|nd|rd|th)\s+season\b/.exec(title);
  if (ordinal?.[1]) return positiveSeason(Number(ordinal[1]));

  const named = /\b(?:season|part|cour)\s*(\d{1,2})\b/.exec(title);
  if (named?.[1]) return positiveSeason(Number(named[1]));

  const trailing = /(?:^|\s)(\d{1,2})(?=\s*:|$)/.exec(title);
  if (trailing?.[1]) return positiveSeason(Number(trailing[1]));

  const roman = /\s(ii|iii|iv|v|vi|vii|viii)(?=\s*:|$)/.exec(title);
  if (roman?.[1]) return ROMAN_NUMBERS[roman[1]] ?? null;

  return null;
}

function positiveSeason(value: number): number | null {
  return Number.isInteger(value) && value >= 1 && value <= 20 ? value : null;
}

/** Scores two cleaned titles, best candidate first. Both must be cleaned. */
export function baseScore(candidate: string, requested: string): number {
  if (!candidate || !requested) return 0;
  if (candidate === requested) return 100;
  if (candidate.startsWith(`${requested} `) || requested.startsWith(`${candidate} `)) return 60;
  if (candidate.includes(requested) || requested.includes(candidate)) return 40;

  // Catalogs name arcs after the franchise ("Demon Slayer: Entertainment
  // District Arc") while TMDB keeps the base title. A shared two-word prefix
  // is the franchise signal those names still have.
  const candidateTokens = candidate.split(' ');
  const requestedTokens = requested.split(' ');
  if (
    candidateTokens.length >= 2 &&
    requestedTokens.length >= 2 &&
    candidateTokens[0] === requestedTokens[0] &&
    candidateTokens[1] === requestedTokens[1]
  ) {
    return 50;
  }

  const significant = requested.split(' ').filter((token) => token.length > 2);
  if (significant.length >= 2) {
    const hits = significant.filter((token) => candidate.includes(token)).length;
    if (hits >= Math.ceil(significant.length * 0.75)) return 25;
  }
  return 0;
}

/** True when a catalog title names the season TMDB asked for. */
export function sameTitle(candidate: string, requested: string): boolean {
  const candidateTitle = cleanTitle(candidate);
  const requestedTitle = cleanTitle(requested);
  if (!candidateTitle || !requestedTitle) return false;
  if (candidateTitle.includes(requestedTitle) || requestedTitle.includes(candidateTitle)) {
    return true;
  }

  const tokens = requestedTitle
    .split(' ')
    .filter(
      (token) => token.length > 2 && !['the', 'and', 'season', 'part', 'arc'].includes(token),
    );
  if (tokens.length === 0) return false;
  const hits = tokens.filter((token) => candidateTitle.includes(token)).length;
  return hits >= Math.ceil(tokens.length * 0.75);
}
