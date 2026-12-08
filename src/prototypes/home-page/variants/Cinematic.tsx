import { useEffect, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { strings } from '@/lib/strings';
import { cn } from '@/lib/utils/cn';
import {
  CATALOG_RAILS,
  CONTINUE_WATCHING,
  FEATURED,
  MY_LIST,
  filterByGenre,
  titleKey,
  type HomeTitle,
} from '../sample-data';
import {
  GenrePills,
  MediaKind,
  PosterArt,
  RailControls,
  SampleBadge,
  SaveButton,
  SectionHeader,
  useSavedTitles,
} from '../shared';

function reducedMotion(): boolean {
  return (
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export function Cinematic(): React.JSX.Element {
  const slides = FEATURED;
  const [index, setIndex] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [manualPaused, setManualPaused] = useState(false);
  const [activeGenre, setActiveGenre] = useState<number | undefined>(undefined);
  const { isSaved, toggle } = useSavedTitles(MY_LIST.map(titleKey));

  const active = slides[Math.min(index, slides.length - 1)] ?? slides[0];

  useEffect(() => {
    if (manualPaused || hovered || reducedMotion() || slides.length < 2) return;
    const timer = window.setInterval(() => {
      setIndex((current) => (current + 1) % slides.length);
    }, 7000);
    return () => window.clearInterval(timer);
  }, [manualPaused, hovered, slides.length]);

  const rails = CATALOG_RAILS.map((rail) => ({
    ...rail,
    items: filterByGenre(rail.items, activeGenre),
  }));

  return (
    <section aria-label={strings.nav.home} className="mx-auto w-full max-w-content">
      <h1 className="sr-only">{strings.nav.home}</h1>

      {/* Full-bleed cinematic hero */}
      <section
        aria-label={strings.home.featured}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        className="bleed-page relative isolate mb-10 overflow-hidden bg-media-deep px-page pb-8 pt-20 text-media-ink sm:pb-10"
      >
        <div
          className="absolute inset-0 -z-10 bg-gradient-to-br from-media-art via-media-art-deep to-media-deep"
          aria-hidden="true"
        />
        <div
          className="absolute inset-0 -z-10 bg-gradient-to-r from-media-scrim-strong via-media-scrim-soft to-transparent"
          aria-hidden="true"
        />
        <div
          className="absolute inset-x-0 bottom-0 -z-10 h-2/3 bg-gradient-to-t from-media-deep via-media-deep/60 to-transparent"
          aria-hidden="true"
        />

        <div className="proto-enter flex min-h-[clamp(420px,56vh,640px)] max-w-[60ch] flex-col justify-end gap-5">
          <div>
            <p className="text-caption font-medium text-media-ink-muted">
              {active?.year ?? strings.home.featured}
            </p>
            <h2 className="mt-2 text-hero font-semibold text-shadow-hero text-media-ink">
              <a
                href={active ? `/title/${active.mediaType}/${active.id}` : undefined}
                className="rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-media-ink"
              >
                {active?.title}
              </a>
            </h2>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-caption font-medium text-media-ink-muted">
              {active ? <MediaKind title={active} /> : null}
              <span className="text-media-ink-faint">
                {active?.isSample ? strings.home.sample : strings.home.trending}
              </span>
            </div>
            <p className="mt-3 max-w-[56ch] text-body leading-6 text-media-ink-muted">
              {active?.overview}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <a
                href={active ? `/title/${active.mediaType}/${active.id}` : undefined}
                className="proto-press inline-flex h-control-lg items-center gap-2 rounded-full bg-media-ink px-6 text-body font-semibold text-media-surface hover:bg-media-ink/90"
              >
                <Play size={16} aria-hidden="true" fill="currentColor" />
                {active?.isSample ? strings.actions.details : strings.actions.play}
              </a>
              {active ? (
                <SaveButton
                  saved={isSaved(titleKey(active))}
                  onToggle={() => toggle(titleKey(active))}
                  title={active.title}
                />
              ) : null}
            </div>

            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1.5">
                {slides.map((item, slideIndex) => (
                  <button
                    key={titleKey(item)}
                    type="button"
                    onClick={() => setIndex(slideIndex)}
                    aria-label={item.title}
                    aria-current={slideIndex === index}
                    className="proto-press py-2"
                  >
                    <span
                      className={cn(
                        'block h-1 rounded-full transition-all duration-[var(--dur-base)]',
                        slideIndex === index ? 'w-7 bg-media-ink' : 'w-3 bg-media-ink/40',
                      )}
                    />
                  </button>
                ))}
              </div>
              {slides.length > 1 ? (
                <button
                  type="button"
                  onClick={() => setManualPaused((value) => !value)}
                  aria-label={
                    manualPaused ? strings.home.playSlideshow : strings.home.pauseSlideshow
                  }
                  aria-pressed={manualPaused}
                  className="proto-press grid size-9 place-items-center rounded-full text-media-ink-muted transition-colors hover:bg-media-scrim hover:text-media-ink"
                >
                  {manualPaused ? (
                    <Play size={14} aria-hidden="true" fill="currentColor" />
                  ) : (
                    <Pause size={14} aria-hidden="true" fill="currentColor" />
                  )}
                </button>
              ) : null}
            </div>
          </div>
        </div>
      </section>

      {/* Continue watching */}
      <section className="mb-11" aria-label={strings.home.continueWatching}>
        <SectionHeader title={strings.home.continueWatching} seeAllTo="/library?tab=continue" />
        <div
          className="no-scrollbar flex snap-x snap-mandatory gap-4 overflow-x-auto pb-1"
          role="list"
        >
          {CONTINUE_WATCHING.map((entry) => (
            <article
              key={titleKey(entry.title)}
              role="listitem"
              className="proto-enter w-[var(--layout-poster-xl)] shrink-0 snap-start"
            >
              <a href={`/title/${entry.title.mediaType}/${entry.title.id}`} className="block">
                <div className="relative aspect-video overflow-hidden rounded-md bg-media-art">
                  <span
                    aria-hidden="true"
                    className="absolute inset-0 grid place-items-center text-h2 font-bold text-media-ink/80"
                  >
                    {entry.title.title
                      .split(/\s+/)
                      .map((w) => w[0] ?? '')
                      .join('')
                      .slice(0, 2)
                      .toUpperCase()}
                  </span>
                  <span className="absolute inset-x-2 bottom-2 h-1 rounded-full bg-media-ink/30">
                    <span
                      className="block h-full rounded-full bg-media-ink"
                      style={{ width: `${entry.progressPercent}%` }}
                    />
                  </span>
                </div>
                <p className="mt-2 truncate text-caption font-medium text-muted">{entry.detail}</p>
                <p className="mt-1 truncate text-body font-medium text-text">{entry.title.title}</p>
                <p className="text-caption text-faint">
                  {entry.remainingMinutes} min left · Sample
                </p>
              </a>
              <a
                href={`/watch/${entry.title.mediaType}-${entry.title.id}`}
                className="proto-press mt-2 inline-flex h-control-md items-center rounded-full bg-accent px-4 text-caption font-semibold text-inverse hover:bg-accent-hover"
                aria-label={`${strings.actions.resume} ${entry.title.title}`}
              >
                {strings.actions.resume}
              </a>
            </article>
          ))}
        </div>
      </section>

      {/* Genre filter */}
      <section className="mb-11" aria-label={strings.home.findByGenre}>
        <h2 className="mb-4 text-h3 font-semibold leading-7 text-text">
          {strings.home.findByGenre}
        </h2>
        <GenrePills activeGenre={activeGenre} onSelectGenre={setActiveGenre} />
      </section>

      {/* Catalog rails */}
      {rails.map((rail) => (
        <RailSection
          key={rail.title}
          title={rail.title}
          seeAllTo={rail.seeAllTo}
          items={rail.items}
          isSaved={isSaved}
          onToggle={toggle}
        />
      ))}
    </section>
  );
}

function RailSection({
  title,
  seeAllTo,
  items,
  isSaved,
  onToggle,
}: {
  title: string;
  seeAllTo: string;
  items: HomeTitle[];
  isSaved: (key: string) => boolean;
  onToggle: (key: string) => void;
}): React.JSX.Element | null {
  const [scrollEl, setScrollEl] = useState<HTMLDivElement | null>(null);

  const page = (direction: -1 | 1): void => {
    if (!scrollEl) return;
    const sign = getComputedStyle(scrollEl).direction === 'rtl' ? -1 : 1;
    scrollEl.scrollBy({
      left: direction * sign * scrollEl.clientWidth * 0.8,
      behavior: reducedMotion() ? 'auto' : 'smooth',
    });
  };

  if (items.length === 0) return null;

  return (
    <section className="mb-11" aria-label={title}>
      <SectionHeader title={title} seeAllTo={seeAllTo}>
        <RailControls onPrev={() => page(-1)} onNext={() => page(1)} />
      </SectionHeader>
      <div className="relative">
        <div
          ref={setScrollEl}
          role="list"
          aria-label={title}
          className="no-scrollbar flex snap-x snap-mandatory gap-4 overflow-x-auto pb-1"
        >
          {items.map((item) => (
            <article
              key={titleKey(item)}
              role="listitem"
              className="proto-enter w-[var(--layout-poster-md)] shrink-0 snap-start"
            >
              <div className="group relative">
                <a href={`/title/${item.mediaType}/${item.id}`} className="block">
                  <div className="overflow-hidden rounded-md">
                    <PosterArt
                      title={item.title}
                      className="transition-transform duration-[var(--dur-slow)] ease-out group-hover:scale-105"
                    />
                  </div>
                </a>
                <div className="absolute end-2 top-2 z-10 flex items-center gap-1.5">
                  <SaveButton
                    saved={isSaved(titleKey(item))}
                    onToggle={() => onToggle(titleKey(item))}
                    title={item.title}
                  />
                </div>
                <span className="absolute bottom-2 start-2 z-10">
                  <SampleBadge />
                </span>
              </div>
              <a href={`/title/${item.mediaType}/${item.id}`} className="mt-2.5 block rounded-sm">
                <p className="text-caption font-medium text-muted">
                  {item.year ?? strings.title.movie} ·{' '}
                  {item.mediaType === 'tv' ? strings.title.tvShow : strings.title.movie}
                </p>
                <p className="mt-1 truncate text-body font-medium text-text">{item.title}</p>
              </a>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
