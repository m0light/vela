import { useCallback, useState, type ReactNode } from 'react';
import { Bookmark, BookmarkCheck, ChevronLeft, ChevronRight } from 'lucide-react';
import { strings } from '@/lib/strings';
import { cn } from '@/lib/utils/cn';
import type { HomeTitle } from './sample-data';
import { GENRES, titleKey } from './sample-data';

export function initials(title: string): string {
  const words = title.split(/\s+/).filter(Boolean);
  const letters = words.slice(0, 2).map((word) => word[0] ?? '').join('');
  return (letters || title.slice(0, 2)).toUpperCase();
}

export function PosterArt({
  title,
  className,
  rounded = 'rounded-md',
}: {
  title: string;
  className?: string;
  rounded?: string;
}): React.JSX.Element {
  return (
    <div
      className={cn(
        'relative aspect-[2/3] overflow-hidden bg-gradient-to-br from-media-art via-media-art-deep to-media-deep',
        rounded,
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="absolute inset-0 grid place-items-center px-2 text-center text-h3 font-bold text-media-ink/80"
      >
        {initials(title)}
      </span>
      <span
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-media-surface/70 to-transparent"
      />
    </div>
  );
}

export function SampleBadge(): React.JSX.Element {
  return (
    <span className="inline-flex h-6 items-center rounded-full bg-media-scrim px-2 text-micro font-semibold text-media-ink backdrop-blur">
      {strings.home.sample}
    </span>
  );
}

export function SectionHeader({
  title,
  seeAllTo,
  seeAllLabel = strings.home.seeAll,
  children,
}: {
  title: string;
  seeAllTo?: string;
  seeAllLabel?: string;
  children?: ReactNode;
}): React.JSX.Element {
  return (
    <header className="mb-4 flex items-center justify-between gap-4">
      <h2 className="text-h3 font-semibold leading-7 text-text">{title}</h2>
      <div className="flex items-center gap-3">
        {children}
        {seeAllTo ? (
          <a
            href={seeAllTo}
            className="rounded-full text-caption font-medium text-muted transition-colors hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {seeAllLabel}
          </a>
        ) : null}
      </div>
    </header>
  );
}

export function GenrePills({
  activeGenre,
  onSelectGenre,
}: {
  activeGenre: number | undefined;
  onSelectGenre: (genreId: number | undefined) => void;
}): React.JSX.Element {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label={strings.home.findByGenre}>
      <button
        type="button"
        onClick={() => onSelectGenre(undefined)}
        aria-pressed={activeGenre === undefined}
        className={cn(
          'proto-press h-10 rounded-full px-4 text-small font-medium',
          activeGenre === undefined ? 'bg-text text-inverse' : 'text-muted hover:bg-bg-hover hover:text-text',
        )}
      >
        {strings.common.titles}
      </button>
      {GENRES.map((genre) => (
        <button
          key={genre.id}
          type="button"
          onClick={() => onSelectGenre(genre.id)}
          aria-pressed={activeGenre === genre.id}
          className={cn(
            'proto-press h-10 rounded-full px-4 text-small font-medium',
            activeGenre === genre.id ? 'bg-text text-inverse' : 'text-muted hover:bg-bg-hover hover:text-text',
          )}
        >
          {genre.name}
        </button>
      ))}
    </div>
  );
}

export function SaveButton({
  saved,
  onToggle,
  title,
  className,
}: {
  saved: boolean;
  onToggle: () => void;
  title: string;
  className?: string;
}): React.JSX.Element {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={saved}
      aria-label={saved ? strings.actions.removeFromList : strings.actions.addToList}
      title={saved ? strings.actions.removeFromList : strings.actions.addToList}
      className={cn(
        'proto-press grid size-9 place-items-center rounded-full border border-media-border bg-media-scrim text-media-ink backdrop-blur',
        'transition-colors hover:bg-media-scrim-strong',
        className,
      )}
    >
      {saved ? <BookmarkCheck size={16} aria-hidden="true" /> : <Bookmark size={16} aria-hidden="true" />}
      <span className="sr-only">{title}</span>
    </button>
  );
}

export function RailControls({
  onPrev,
  onNext,
  prevDisabled,
  nextDisabled,
}: {
  onPrev: () => void;
  onNext: () => void;
  prevDisabled?: boolean;
  nextDisabled?: boolean;
}): React.JSX.Element {
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        aria-label={strings.home.previous}
        disabled={prevDisabled}
        onClick={onPrev}
        className="proto-press grid size-9 place-items-center rounded-full text-faint transition-colors hover:bg-bg-hover hover:text-text disabled:opacity-25"
      >
        <ChevronLeft size={17} aria-hidden="true" className="rtl:rotate-180" />
      </button>
      <button
        type="button"
        aria-label={strings.home.next}
        disabled={nextDisabled}
        onClick={onNext}
        className="proto-press grid size-9 place-items-center rounded-full text-faint transition-colors hover:bg-bg-hover hover:text-text disabled:opacity-25"
      >
        <ChevronRight size={17} aria-hidden="true" className="rtl:rotate-180" />
      </button>
    </div>
  );
}

export function useSavedTitles(initial: string[] = []): {
  saved: string[];
  isSaved: (key: string) => boolean;
  toggle: (key: string) => void;
} {
  const [saved, setSaved] = useState<string[]>(initial);
  const isSaved = useCallback((key: string) => saved.includes(key), [saved]);
  const toggle = useCallback((key: string) => {
    setSaved((current) => (current.includes(key) ? current.filter((k) => k !== key) : [...current, key]));
  }, []);
  return { saved, isSaved, toggle };
}

export function MediaKind({ title }: { title: HomeTitle }): React.JSX.Element {
  return (
    <span className="text-caption font-medium text-faint">
      {title.mediaType === 'tv' ? strings.title.tvShow : strings.title.movie}
    </span>
  );
}

export { titleKey };
