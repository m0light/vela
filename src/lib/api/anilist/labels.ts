import { strings } from '@/lib/strings';
import type { AnimeFormat } from './types';

/** Localized label for an AniList format; null renders the generic Movie/TV label. */
export function animeFormatLabel(format: AnimeFormat | null | undefined): string | null {
  switch (format) {
    case 'TV':
      return strings.anime.formats.tv;
    case 'TV_SHORT':
      return strings.anime.formats.tvShort;
    case 'MOVIE':
      return strings.anime.formats.movie;
    case 'SPECIAL':
      return strings.anime.formats.special;
    case 'OVA':
      return strings.anime.formats.ova;
    case 'ONA':
      return strings.anime.formats.ona;
    case 'MUSIC':
      return strings.anime.formats.music;
    default:
      return null;
  }
}
