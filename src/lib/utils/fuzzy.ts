/** Lowercase and strip accents/punctuation so spelling variants compare cleanly. */
export function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Levenshtein distance between two strings. */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const substitution = (previous[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1);
      current[j] = Math.min((current[j - 1] ?? 0) + 1, (previous[j] ?? 0) + 1, substitution);
    }
    previous = current;
  }
  return previous[b.length] ?? 0;
}

function tokenMatches(queryToken: string, titleToken: string): boolean {
  if (titleToken.startsWith(queryToken)) return true;
  const tolerance = Math.max(1, Math.floor(queryToken.length / 4));
  return editDistance(queryToken, titleToken) <= tolerance;
}

/**
 * Scores a title against a query. Zero means no match; higher scores sort first.
 * Tolerates partial words, reordered words and small typos so callers do not
 * need an exact spelling.
 */
export function fuzzyScore(query: string, text: string): number {
  const q = normalizeText(query);
  const t = normalizeText(text);
  if (!q || !t) return 0;
  if (t === q) return 100;
  if (t.startsWith(q)) return 90;
  if (t.includes(q)) return 80;

  const queryTokens = q.split(' ').filter(Boolean);
  const titleTokens = t.split(' ').filter(Boolean);
  if (queryTokens.every((token) => titleTokens.some((word) => tokenMatches(token, word)))) {
    return 60;
  }

  const tolerance = Math.max(1, Math.floor(q.length / 4));
  if (editDistance(q, t) <= tolerance) return 40;
  return 0;
}
