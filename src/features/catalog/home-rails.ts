import type { MediaSummary } from '@/lib/types';
import type { HomeRail } from './use-home-catalog';

/** Stable identity for a title across rails, hero and Continue. */
export function mediaKey(item: Pick<MediaSummary, 'mediaType' | 'id'>): string {
  return `${item.mediaType}:${item.id}`;
}

/**
 * Removes titles that are already on the page (hero, Continue, a personal
 * rail) and titles that repeat across sections. The first rail that claims a
 * title keeps it, so discovery rails stay as varied as the catalog allows.
 */
export function dedupeRails(
  rails: readonly HomeRail[],
  reserved: Iterable<string>,
  limit = 20,
): HomeRail[] {
  const seen = new Set(reserved);

  return rails
    .map((rail) => {
      const items: MediaSummary[] = [];
      for (const item of rail.items) {
        if (items.length >= limit) break;
        const key = mediaKey(item);
        if (seen.has(key)) continue;
        seen.add(key);
        items.push(item);
      }
      return { ...rail, items };
    })
    .filter((rail) => rail.items.length > 0);
}
