import { useState } from 'react';
import { strings } from '@/lib/strings';
import {
  CATALOG_RAILS,
  MY_LIST,
  SAMPLE_TITLES,
  filterByGenre,
  titleKey,
  type HomeTitle,
} from '../sample-data';
import {
  GenrePills,
  MediaKind,
  PosterArt,
  SampleBadge,
  SaveButton,
  SectionHeader,
  useSavedTitles,
} from '../shared';

function pickFeatured(featuredId: string, titles: HomeTitle[]): HomeTitle {
  return titles.find((title) => titleKey(title) === featuredId) ?? titles[0] ?? MY_LIST[0]!;
}

export function Editorial(): React.JSX.Element {
  const [activeGenre, setActiveGenre] = useState<number | undefined>(undefined);
  const [featuredId, setFeaturedId] = useState<string>(() => titleKey(SAMPLE_TITLES[0] ?? MY_LIST[0]!));
  const { isSaved, toggle } = useSavedTitles(MY_LIST.map(titleKey));

  const catalog = filterByGenre(SAMPLE_TITLES, activeGenre);
  const featured = pickFeatured(featuredId, catalog.length > 0 ? catalog : SAMPLE_TITLES);
  const myList = filterByGenre(MY_LIST, activeGenre);

  return (
    <section aria-label={strings.nav.home} className="mx-auto w-full max-w-content px-page pb-24 pt-20">
      <h1 className="sr-only">{strings.nav.home}</h1>

      {/* Editorial header: open, large type, no kicker */}
      <header className="proto-enter mb-10 max-w-[60ch]">
        <h2 className="text-page-title font-semibold text-text">{strings.home.findTonight}</h2>
        <p className="mt-3 text-body text-muted">
          {strings.app.description}
        </p>
      </header>

      {/* Asymmetric magazine grid; click a title to feature it. */}
      <div className="mb-12 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {/* Featured cell */}
        <article className="proto-enter relative col-span-2 row-span-2 overflow-hidden rounded-lg bg-media-deep text-media-ink lg:col-span-2">
          <div className="absolute inset-0 bg-gradient-to-br from-media-art via-media-art-deep to-media-deep" aria-hidden="true" />
          <div className="relative flex h-full min-h-[24rem] flex-col justify-end gap-4 p-6">
            <div className="flex flex-wrap items-center gap-2">
              <SampleBadge />
              <MediaKind title={featured} />
            </div>
            <h2 className="max-w-[18ch] text-hero font-semibold text-media-ink">
              <a href={`/title/${featured.mediaType}/${featured.id}`} className="rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-media-ink">
                {featured.title}
              </a>
            </h2>
            <p className="max-w-[52ch] text-body leading-6 text-media-ink-muted">{featured.overview}</p>
            <p className="text-caption font-medium text-media-ink-muted">
              {featured.year ?? strings.home.featured} · {strings.home.featured}
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              <a
                href={`/title/${featured.mediaType}/${featured.id}`}
                className="proto-press inline-flex h-control-lg items-center rounded-full bg-media-ink px-6 text-body font-semibold text-media-surface hover:bg-media-ink/90"
              >
                {strings.actions.details}
              </a>
              <SaveButton saved={isSaved(titleKey(featured))} onToggle={() => toggle(titleKey(featured))} title={featured.title} />
            </div>
          </div>
        </article>

        {catalog.slice(0, 8).map((item) => (
          <EditorialCell
            key={titleKey(item)}
            item={item}
            featured={titleKey(item) === titleKey(featured)}
            saved={isSaved(titleKey(item))}
            onFeature={() => setFeaturedId(titleKey(item))}
            onToggleSave={() => toggle(titleKey(item))}
          />
        ))}
      </div>

      {/* Genre filter */}
      <section className="mb-12" aria-label={strings.home.findByGenre}>
        <h2 className="mb-4 text-h3 font-semibold leading-7 text-text">{strings.home.findByGenre}</h2>
        <GenrePills activeGenre={activeGenre} onSelectGenre={setActiveGenre} />
      </section>

      {/* My list */}
      <section className="mb-12" aria-label={strings.home.myList}>
        <SectionHeader title={strings.home.myList} seeAllTo="/library" />
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
          {myList.map((item) => (
            <EditorialCell
              key={titleKey(item)}
              item={item}
              featured={false}
              saved={isSaved(titleKey(item))}
              onFeature={() => setFeaturedId(titleKey(item))}
              onToggleSave={() => toggle(titleKey(item))}
            />
          ))}
        </div>
      </section>

      {/* Catalog rails as open hairline sections, no horizontal scroll */}
      {CATALOG_RAILS.map((rail) => (
        <section key={rail.title} className="mb-12 border-t border-border pt-8" aria-label={rail.title}>
          <SectionHeader title={rail.title} seeAllTo={rail.seeAllTo} />
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
            {filterByGenre(rail.items, activeGenre)
              .slice(0, 6)
              .map((item) => (
                <EditorialCell
                  key={titleKey(item)}
                  item={item}
                  featured={false}
                  saved={isSaved(titleKey(item))}
                  onFeature={() => setFeaturedId(titleKey(item))}
                  onToggleSave={() => toggle(titleKey(item))}
                />
              ))}
          </div>
        </section>
      ))}
    </section>
  );
}

function EditorialCell({
  item,
  featured,
  saved,
  onFeature,
  onToggleSave,
}: {
  item: HomeTitle;
  featured: boolean;
  saved: boolean;
  onFeature: () => void;
  onToggleSave: () => void;
}): React.JSX.Element {
  return (
    <article className="proto-enter group relative">
      <button
        type="button"
        onClick={onFeature}
        aria-pressed={featured}
        aria-label={`${strings.home.featured}: ${item.title}`}
        className="proto-press block w-full overflow-hidden rounded-md"
      >
        <div className="overflow-hidden rounded-md">
          <PosterArt title={item.title} className="transition-transform duration-[var(--dur-slow)] ease-out group-hover:scale-105" />
        </div>
      </button>
      <div className="absolute end-2 top-2 z-10">
        <SaveButton saved={saved} onToggle={onToggleSave} title={item.title} />
      </div>
      <span className="absolute bottom-2 start-2 z-10">
        <SampleBadge />
      </span>
      <div className="mt-2.5">
        <a
          href={`/title/${item.mediaType}/${item.id}`}
          className="block rounded-sm"
        >
          <p className="text-caption font-medium text-muted">
            {item.year ?? strings.title.movie} · {item.mediaType === 'tv' ? strings.title.tvShow : strings.title.movie}
          </p>
          <p className="mt-1 line-clamp-1 text-body font-medium">{item.title}</p>
        </a>
      </div>
    </article>
  );
}
