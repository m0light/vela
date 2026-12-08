import type { AnimeCardItem } from '@/lib/api/anilist/cards';
import type { AnimeSummary } from '@/lib/api/anilist/types';
import { MediaCard } from '@/components/media/media-card';
import { strings } from '@/lib/strings';
import type { MediaSummary } from '@/lib/types';
import { AnimeFallbackCard } from './anime-fallback-card';

export interface AnimeGridProps {
  items: AnimeCardItem[];
  progress: Record<string, number>;
  onOpenInfo: (anime: AnimeSummary) => void;
  onQuickLook?: ((item: MediaSummary) => void) | undefined;
}

export function AnimeGrid({
  items,
  progress,
  onOpenInfo,
  onQuickLook,
}: AnimeGridProps): React.JSX.Element {
  return (
    <div
      role="list"
      aria-label={strings.common.titles}
      className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-7"
    >
      {items.map((item) => {
        const percent = item.media
          ? progress[`${item.media.mediaType}:${item.media.id}`]
          : undefined;
        return (
          <div key={item.anime.id} role="listitem">
            {item.media ? (
              <MediaCard
                item={item.media}
                {...(percent === undefined ? {} : { progressPercent: percent })}
                {...(onQuickLook === undefined ? {} : { onQuickLook })}
              />
            ) : (
              <AnimeFallbackCard anime={item.anime} onOpenInfo={() => onOpenInfo(item.anime)} />
            )}
          </div>
        );
      })}
    </div>
  );
}
