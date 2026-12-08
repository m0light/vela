import {
  AudioLines,
  Clapperboard,
  Compass,
  Drama,
  Film,
  Ghost,
  Heart,
  Landmark,
  Palette,
  Rocket,
  Search,
  Sparkles,
  Swords,
  Users,
  VenetianMask,
  Eye,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useGenres } from '@/features/title/use-title';
import { useScrollEdges } from '@/lib/hooks/use-scroll-edges';
import { strings } from '@/lib/strings';
import type { Genre, MediaType } from '@/lib/types';
import { cn } from '@/lib/utils/cn';

const MOVIE_FALLBACK_GENRES: Genre[] = [
  { id: 28, name: 'Action' },
  { id: 35, name: 'Comedy' },
  { id: 36, name: 'History' },
  { id: 18, name: 'Drama' },
  { id: 878, name: 'Science Fiction' },
  { id: 14, name: 'Fantasy' },
  { id: 10402, name: 'Music' },
  { id: 99, name: 'Documentary' },
  { id: 16, name: 'Animation' },
  { id: 53, name: 'Thriller' },
];

const TV_FALLBACK_GENRES: Genre[] = [
  { id: 10759, name: 'Action & Adventure' },
  { id: 35, name: 'Comedy' },
  { id: 80, name: 'Crime' },
  { id: 18, name: 'Drama' },
  { id: 9648, name: 'Mystery' },
  { id: 10765, name: 'Sci-Fi & Fantasy' },
  { id: 10751, name: 'Family' },
  { id: 16, name: 'Animation' },
  { id: 99, name: 'Documentary' },
  { id: 37, name: 'Western' },
];

/** The reference row mixes moods; keep its order instead of TMDB's id order. */
const PREFERRED_ORDER: Record<MediaType, number[]> = {
  movie: [28, 35, 36, 18, 878, 14, 10402, 99, 16, 53],
  tv: [10759, 35, 80, 18, 9648, 10765, 10751, 16, 99, 37],
};

const ICONS: Record<number, typeof Film> = {
  28: Swords,
  12: Compass,
  16: Palette,
  35: VenetianMask,
  80: Eye,
  18: Drama,
  14: Sparkles,
  27: Ghost,
  9648: Search,
  878: Rocket,
  53: Eye,
  10749: Heart,
  99: Clapperboard,
  36: Landmark,
  10402: AudioLines,
  10751: Users,
  10759: Swords,
  10765: Rocket,
  37: Landmark,
};

interface GenrePillsProps {
  type?: MediaType;
  /** Highlights the active genre when the pills are used as a filter control. */
  activeGenre?: number | undefined;
  /** Turns the pills into buttons that update the current page instead of links. */
  onSelectGenre?: ((genreId: number | undefined) => void) | undefined;
  /** Multi-select mode: every selected genre stays active. */
  activeGenres?: readonly number[] | undefined;
  onToggleGenre?: ((genreId: number) => void) | undefined;
  onClearGenres?: (() => void) | undefined;
}

function pillClass(active: boolean): string {
  return cn(
    'flex h-10 shrink-0 items-center gap-2 rounded-full px-3 text-small font-medium transition-colors',
    active ? 'bg-text text-inverse' : 'text-muted hover:bg-bg-hover hover:text-text',
  );
}

export function GenrePills({
  type = 'movie',
  activeGenre,
  onSelectGenre,
  activeGenres,
  onToggleGenre,
  onClearGenres,
}: GenrePillsProps = {}): React.JSX.Element {
  const genres = useGenres(type);
  const fallback = type === 'tv' ? TV_FALLBACK_GENRES : MOVIE_FALLBACK_GENRES;
  const available = genres.data && genres.data.length > 0 ? genres.data : fallback;
  const byId = new Map(available.map((genre) => [genre.id, genre]));
  const preferred = PREFERRED_ORDER[type]
    .map((id) => byId.get(id))
    .filter((genre): genre is Genre => genre !== undefined);
  // Every genre stays reachable; the curated ones lead and the rest follow.
  const rest = available
    .filter((genre) => !PREFERRED_ORDER[type].includes(genre.id))
    .sort((left, right) => left.name.localeCompare(right.name));
  const all = preferred.length >= 6 ? [...preferred, ...rest] : available;
  const basePath = type === 'tv' ? '/tv' : '/movies';
  const controlled = onSelectGenre !== undefined || onToggleGenre !== undefined;
  // Link rails stay compact; the filter row shows the whole catalog.
  const list = controlled ? all : all.slice(0, 10);
  const { ref: viewport, edges } = useScrollEdges<HTMLDivElement>(
    list.map((genre) => genre.name).join('|'),
  );
  const selected = activeGenres ?? (activeGenre === undefined ? [] : [activeGenre]);
  const allActive = selected.length === 0;
  const clear = (): void => {
    if (onClearGenres) onClearGenres();
    else onSelectGenre?.(undefined);
  };
  const pick = (genreId: number): void => {
    if (onToggleGenre) onToggleGenre(genreId);
    else onSelectGenre?.(genreId);
  };

  return (
    <section
      aria-label={strings.home.findByGenre}
      className="my-9 grid gap-x-5 gap-y-2 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center"
    >
      <p className="text-caption leading-4 text-muted sm:whitespace-nowrap">
        {strings.home.findByGenre}
      </p>
      <div className="relative min-w-0">
        <div ref={viewport} className="no-scrollbar flex items-center gap-2.5 overflow-x-auto">
          {controlled ? (
            <button
              type="button"
              aria-pressed={allActive}
              onClick={clear}
              className={pillClass(allActive)}
            >
              {strings.browse.allGenres}
            </button>
          ) : (
            <Link to={basePath} className={pillClass(true)}>
              {strings.browse.allGenres}
            </Link>
          )}
          {list.map((genre) => {
            const Icon = ICONS[genre.id] ?? Film;
            const isActive = selected.includes(genre.id);
            const content = (
              <>
                <Icon
                  size={15}
                  aria-hidden="true"
                  className={isActive ? 'opacity-70' : 'text-muted'}
                />
                {genre.name}
              </>
            );

            return controlled ? (
              <button
                key={genre.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => pick(genre.id)}
                className={pillClass(isActive)}
              >
                {content}
              </button>
            ) : (
              <Link key={genre.id} to={`/genre/${type}/${genre.id}`} className={pillClass(false)}>
                {content}
              </Link>
            );
          })}
        </div>
        {!edges.start ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 start-0 w-8 bg-gradient-to-r from-surface to-transparent rtl:bg-gradient-to-l"
          />
        ) : null}
        {!edges.end ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 end-0 w-8 bg-gradient-to-l from-surface to-transparent rtl:bg-gradient-to-r"
          />
        ) : null}
      </div>
    </section>
  );
}
