import { ExternalLink, Star } from 'lucide-react';
import { Artwork } from '@/components/media/artwork';
import { Button, Dialog } from '@/components/ui';
import { animeFormatLabel } from '@/lib/api/anilist/labels';
import { animeDisplayTitle, stripAniListHtml } from '@/lib/api/anilist/mappers';
import type { AnimeSummary } from '@/lib/api/anilist/types';
import { usePlatform } from '@/lib/platform/provider';
import { strings } from '@/lib/strings';
import { initials } from '@/lib/utils/initials';

export interface AnimeInfoDialogProps {
  anime: AnimeSummary | null;
  onClose: () => void;
}

function seasonLabel(season: AnimeSummary['season']): string | null {
  switch (season) {
    case 'WINTER':
      return strings.anime.seasons.winter;
    case 'SPRING':
      return strings.anime.seasons.spring;
    case 'SUMMER':
      return strings.anime.seasons.summer;
    case 'FALL':
      return strings.anime.seasons.fall;
    default:
      return null;
  }
}

function metaLine(anime: AnimeSummary): string {
  const seasonName = seasonLabel(anime.season);
  const season = seasonName
    ? `${seasonName} ${anime.seasonYear ?? ''}`.trim()
    : anime.seasonYear
      ? String(anime.seasonYear)
      : null;
  const episodes =
    anime.episodes !== null && anime.episodes > 0
      ? `${anime.episodes} ${strings.anime.episodes}`
      : null;
  return [animeFormatLabel(anime.format), season, episodes]
    .filter((part): part is string => Boolean(part))
    .join(' · ');
}

export function AnimeInfoDialog({ anime, onClose }: AnimeInfoDialogProps): React.JSX.Element {
  const platform = usePlatform();
  const title = anime ? animeDisplayTitle(anime) : '';
  const score =
    anime?.averageScore !== null && anime?.averageScore !== undefined && anime.averageScore > 0
      ? (anime.averageScore / 10).toFixed(1)
      : null;

  return (
    <Dialog
      open={anime !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={title}
      titleDir="auto"
      {...(anime ? { description: metaLine(anime) } : {})}
    >
      {anime ? (
        <div className="grid gap-5 sm:grid-cols-[152px_minmax(0,1fr)]">
          <div className="relative aspect-[2/3] overflow-hidden rounded-md bg-media-art">
            <Artwork
              path={anime.coverImage.extraLarge ?? anime.coverImage.large}
              alt=""
              size="w342"
              srcSizes={['w342', 'w500']}
              sizes="152px"
              fallback={
                <span
                  aria-hidden="true"
                  className="absolute inset-0 grid place-items-center text-h2 font-bold text-media-ink/70"
                >
                  {initials(title)}
                </span>
              }
            />
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-small text-muted">
              {score ? (
                <span className="inline-flex items-center gap-1">
                  <Star
                    size={12}
                    aria-hidden="true"
                    fill="currentColor"
                    className="text-[var(--star)]"
                  />
                  <span className="font-medium text-text">{score}</span>
                  <span className="text-faint">{strings.anime.score}</span>
                </span>
              ) : null}
              <span>
                {strings.anime.popularity}: {anime.popularity.toLocaleString()}
              </span>
            </div>

            {anime.genres.length > 0 ? (
              <p dir="auto" className="mt-3 text-caption text-muted">
                {anime.genres.join(' · ')}
              </p>
            ) : null}

            {anime.description ? (
              <p dir="auto" className="mt-3 line-clamp-6 text-small leading-6 text-muted">
                {stripAniListHtml(anime.description)}
              </p>
            ) : null}

            <p className="mt-4 text-small leading-6 text-muted">{strings.anime.notLinkedBody}</p>

            <Button
              className="mt-5"
              variant="secondary"
              onClick={() => void platform.openExternal(`https://anilist.co/anime/${anime.id}`)}
            >
              <ExternalLink size={16} aria-hidden="true" />
              {strings.anime.openOnAniList}
            </Button>
          </div>
        </div>
      ) : null}
    </Dialog>
  );
}
