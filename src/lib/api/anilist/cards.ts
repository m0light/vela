import type { MediaSummary } from '@/lib/types';
import { toMediaSummary } from './mappers';
import { getBundledAnimeMatch, resolveAnimeMatch } from './tmdb-map';
import type { AnimeSummary } from './types';

export interface AnimeCardItem {
  anime: AnimeSummary;
  media: MediaSummary | null;
}

export interface MapAnimeCardsOptions {
  allowSearch: boolean;
  signal?: AbortSignal | undefined;
  maxSearches?: number | undefined;
}

const DEFAULT_MAX_SEARCHES = 6;

function cardKey(card: AnimeCardItem): string {
  return card.media ? `${card.media.mediaType}:${card.media.id}` : `anilist:${card.anime.id}`;
}

/** One TMDB title per page; the higher-popularity entry represents it. */
export function dedupeAnimeCards(cards: AnimeCardItem[]): AnimeCardItem[] {
  const byKey = new Map<string, AnimeCardItem>();
  for (const card of cards) {
    const key = cardKey(card);
    const existing = byKey.get(key);
    if (!existing || card.anime.popularity > existing.anime.popularity) {
      byKey.set(key, card);
    }
  }
  return [...byKey.values()];
}

/**
 * Resolves each AniList entry to a TMDB card. Bundled ids are free; unknown
 * ids use the capped, cached TMDB search fallback and never a guessed id.
 */
export async function mapAnimeCards(
  items: AnimeSummary[],
  options: MapAnimeCardsOptions,
): Promise<AnimeCardItem[]> {
  const cards: AnimeCardItem[] = [];
  const maxSearches = options.maxSearches ?? DEFAULT_MAX_SEARCHES;
  let searches = 0;

  for (const anime of items) {
    let match = await getBundledAnimeMatch(anime.id);
    if (!match && options.allowSearch && searches < maxSearches) {
      searches += 1;
      match = await resolveAnimeMatch(anime, {
        allowSearch: true,
        ...(options.signal ? { signal: options.signal } : {}),
      });
    }
    cards.push({ anime, media: match ? toMediaSummary(anime, match) : null });
  }

  return dedupeAnimeCards(cards);
}
