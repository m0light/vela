/**
 * Only well-formed YouTube keys reach the embed URL, so a malformed trailer
 * value can never inject a different host or query.
 */
export function youtubeEmbedUrl(key: string, autoplay = true): string | null {
  if (!/^[A-Za-z0-9_-]{6,20}$/.test(key)) return null;
  return `https://www.youtube-nocookie.com/embed/${key}?${autoplay ? 'autoplay=1&' : ''}rel=0`;
}
