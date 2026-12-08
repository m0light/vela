import { Star } from 'lucide-react';
import { Artwork } from '@/components/media/artwork';
import { animeFormatLabel } from '@/lib/api/anilist/labels';
import { animeDisplayTitle } from '@/lib/api/anilist/mappers';
import type { AnimeSummary } from '@/lib/api/anilist/types';
import { strings } from '@/lib/strings';
import { initials } from '@/lib/utils/initials';

export interface AnimeFallbackCardProps {
  anime: AnimeSummary;
  onOpenInfo: () => void;
}

/** An AniList entry with no verified TMDB title: details only, never a broken link. */
export function AnimeFallbackCard({
  anime,
  onOpenInfo,
}: AnimeFallbackCardProps): React.JSX.Element {
  const title = animeDisplayTitle(anime);
  const score =
    anime.averageScore !== null && anime.averageScore > 0
      ? (anime.averageScore / 10).toFixed(1)
      : null;
  const format = animeFormatLabel(anime.format);

  return (
    <div className="group relative block w-full">
      <button
        type="button"
        onClick={onOpenInfo}
        aria-label={`${strings.anime.notLinked}: ${title}`}
        className="block w-full text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
      >
        <span className="relative block aspect-[2/3] overflow-hidden rounded-md bg-media-art">
          <Artwork
            path={anime.coverImage.extraLarge ?? anime.coverImage.large}
            alt=""
            size="w342"
            srcSizes={['w342', 'w500']}
            sizes="(max-width: 640px) 148px, 164px"
            className="absolute inset-0 transition-transform duration-[var(--dur-slow)] ease-out group-hover:scale-[1.05]"
            fallback={
              <span
                aria-hidden="true"
                className="absolute inset-0 grid place-items-center px-4 text-center text-h2 font-bold text-media-ink/80"
              >
                {initials(title)}
              </span>
            }
          />
          <span className="absolute start-2 top-2 rounded-full bg-media-scrim px-2 py-0.5 text-micro font-semibold tracking-[0.1em] text-media-ink backdrop-blur">
            {strings.anime.notLinked}
          </span>
        </span>
        <span className="mt-2.5 block px-0.5">
          <span className="flex items-center gap-1.5 text-caption font-medium text-muted">
            {score ? (
              <>
                <Star
                  size={11}
                  aria-hidden="true"
                  fill="currentColor"
                  className="text-[var(--star)]"
                />
                <span>{score}</span>
                <span className="text-faint">{strings.title.anilist}</span>
              </>
            ) : null}
            {anime.seasonYear ? <span>{anime.seasonYear}</span> : null}
            {format ? <span className="text-faint">{format}</span> : null}
          </span>
          <span
            dir="auto"
            className="mt-1 line-clamp-2 block text-body font-medium leading-5 text-text"
          >
            {title}
          </span>
        </span>
      </button>
    </div>
  );
}
