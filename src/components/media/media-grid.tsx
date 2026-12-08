import { strings } from '@/lib/strings';
import type { MediaSummary } from '@/lib/types';
import { MediaCard } from './media-card';
import { VirtualMediaGrid } from './virtual-media-grid';

interface MediaGridProps {
  items: MediaSummary[];
  showSampleBadge?: boolean;
  /** Progress percentage keyed by `mediaType:id`. */
  progress?: Record<string, number>;
  /** Titles with no progress left, keyed by `mediaType:id`. */
  watched?: ReadonlySet<string>;
  onQuickLook?: ((item: MediaSummary) => void) | undefined;
}

/** Deduplicates by media type + id so paged results never repeat a card. */
export function dedupeItems(items: MediaSummary[]): MediaSummary[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = `${item.mediaType}:${item.id}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function MediaGrid({
  items,
  showSampleBadge = false,
  progress,
  watched,
  onQuickLook,
}: MediaGridProps): React.JSX.Element {
  const unique = dedupeItems(items);

  if (unique.length > 60) {
    return (
      <VirtualMediaGrid
        items={unique}
        showSampleBadge={showSampleBadge}
        {...(progress === undefined ? {} : { progress })}
        {...(watched === undefined ? {} : { watched })}
        {...(onQuickLook === undefined ? {} : { onQuickLook })}
      />
    );
  }

  return (
    <div
      role="list"
      aria-label={strings.common.titles}
      className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-7"
    >
      {unique.map((item) => {
        const key = `${item.mediaType}:${item.id}`;
        const percent = progress?.[key];
        return (
          <div key={`${item.mediaType}-${item.id}`} role="listitem">
            <MediaCard
              item={item}
              showSampleBadge={showSampleBadge}
              {...(percent === undefined ? {} : { progressPercent: percent })}
              watched={watched?.has(key) ?? false}
              onQuickLook={onQuickLook}
            />
          </div>
        );
      })}
    </div>
  );
}
