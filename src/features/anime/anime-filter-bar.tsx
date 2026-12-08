import { ArrowUpDown, CalendarDays, Clapperboard, Radio, Search, Tags, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { FilterSelect } from '@/features/catalog/browse-controls';
import {
  ANIME_FORMATS,
  ANIME_GENRES,
  ANIME_SEASONS,
  ANIME_SORTS,
  ANIME_STATUSES,
} from '@/lib/api/anilist/options';
import type { AnimeFormat, AnimeSeason, AnimeSort, AnimeStatus } from '@/lib/api/anilist/types';
import { strings } from '@/lib/strings';
import { animeYearOptions, hasAnimeFilters, type AnimeState } from './anime-filters';

interface AnimeFilterLabels {
  sort: Record<AnimeSort, string>;
  format: Record<AnimeFormat, string>;
  status: Record<AnimeStatus, string>;
  season: Record<AnimeSeason, string>;
}

/**
 * Read the dictionary during render, not at module load: the app swaps the
 * active language in place, so module-level label maps would freeze English.
 */
function filterLabels(): AnimeFilterLabels {
  return {
    sort: {
      POPULARITY_DESC: strings.anime.sorts.popular,
      SCORE_DESC: strings.anime.sorts.topRated,
      TRENDING_DESC: strings.anime.sorts.trending,
      START_DATE_DESC: strings.anime.sorts.newest,
      FAVOURITES_DESC: strings.anime.sorts.favourites,
    },
    format: {
      TV: strings.anime.formats.tv,
      TV_SHORT: strings.anime.formats.tvShort,
      MOVIE: strings.anime.formats.movie,
      SPECIAL: strings.anime.formats.special,
      OVA: strings.anime.formats.ova,
      ONA: strings.anime.formats.ona,
      MUSIC: strings.anime.formats.music,
    },
    status: {
      RELEASING: strings.anime.statuses.airing,
      FINISHED: strings.anime.statuses.finished,
      NOT_YET_RELEASED: strings.anime.statuses.upcoming,
      CANCELLED: strings.anime.statuses.cancelled,
      HIATUS: strings.anime.statuses.hiatus,
    },
    season: {
      WINTER: strings.anime.seasons.winter,
      SPRING: strings.anime.seasons.spring,
      SUMMER: strings.anime.seasons.summer,
      FALL: strings.anime.seasons.fall,
    },
  };
}

const SEARCH_DEBOUNCE_MS = 300;

export interface AnimeFilterBarProps {
  state: AnimeState;
  onChange: (patch: Partial<AnimeState>) => void;
  onReset: () => void;
}

export function AnimeFilterBar({
  state,
  onChange,
  onReset,
}: AnimeFilterBarProps): React.JSX.Element {
  const [search, setSearch] = useState(state.q ?? '');
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const currentQuery = state.q ?? '';

  useEffect(() => {
    // Keep the user's trailing space while they continue typing; only replace
    // the field when the URL actually carries a different query.
    setSearch((value) => (value.trim() === currentQuery ? value : currentQuery));
  }, [currentQuery]);

  useEffect(() => {
    if (search.trim() === currentQuery) return;
    const timer = setTimeout(() => {
      onChangeRef.current({ q: search.trim() || undefined });
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [search, currentQuery]);

  const years = animeYearOptions();
  const labels = filterLabels();

  return (
    <div className="mb-8 flex flex-wrap items-end gap-x-5 gap-y-3 border-y border-border py-4">
      <label className="relative flex h-10 min-w-[200px] flex-1 items-center sm:max-w-[280px]">
        <span className="sr-only">{strings.anime.search}</span>
        <Search
          size={14}
          aria-hidden="true"
          className="pointer-events-none absolute start-0 text-faint"
        />
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          aria-label={strings.anime.search}
          placeholder={strings.anime.searchPlaceholder}
          className="h-10 w-full rounded-none border-0 border-b border-border bg-transparent ps-6 pe-2 text-small font-medium text-text outline-none transition-colors placeholder:text-faint hover:border-border-strong focus-visible:border-text"
        />
      </label>

      <FilterSelect
        label={strings.anime.filters.sort}
        icon={ArrowUpDown}
        value={state.sort}
        onChange={(value) => onChange({ sort: value as AnimeSort })}
      >
        {ANIME_SORTS.map((sort) => (
          <option key={sort} value={sort}>
            {labels.sort[sort]}
          </option>
        ))}
      </FilterSelect>

      <FilterSelect
        label={strings.anime.filters.format}
        icon={Clapperboard}
        value={state.format ?? ''}
        onChange={(value) => onChange({ format: (value || undefined) as AnimeFormat | undefined })}
      >
        <option value="">{strings.anime.filters.any}</option>
        {ANIME_FORMATS.map((format) => (
          <option key={format} value={format}>
            {labels.format[format]}
          </option>
        ))}
      </FilterSelect>

      <FilterSelect
        label={strings.anime.filters.status}
        icon={Radio}
        value={state.status ?? ''}
        onChange={(value) => onChange({ status: (value || undefined) as AnimeStatus | undefined })}
      >
        <option value="">{strings.anime.filters.any}</option>
        {ANIME_STATUSES.map((status) => (
          <option key={status} value={status}>
            {labels.status[status]}
          </option>
        ))}
      </FilterSelect>

      <FilterSelect
        label={strings.anime.filters.season}
        icon={CalendarDays}
        value={state.season ?? ''}
        onChange={(value) => onChange({ season: (value || undefined) as AnimeSeason | undefined })}
      >
        <option value="">{strings.anime.filters.any}</option>
        {ANIME_SEASONS.map((season) => (
          <option key={season} value={season}>
            {labels.season[season]}
          </option>
        ))}
      </FilterSelect>

      <FilterSelect
        label={strings.anime.filters.year}
        icon={CalendarDays}
        value={state.year === undefined ? '' : String(state.year)}
        onChange={(value) => onChange({ year: value ? Number(value) : undefined })}
      >
        <option value="">{strings.anime.filters.any}</option>
        {years.map((year) => (
          <option key={year} value={year}>
            {year}
          </option>
        ))}
      </FilterSelect>

      <FilterSelect
        label={strings.anime.filters.genre}
        icon={Tags}
        value={state.genre ?? ''}
        onChange={(value) => onChange({ genre: value || undefined })}
        className="min-w-[150px]"
      >
        <option value="">{strings.anime.filters.any}</option>
        {ANIME_GENRES.map((genre) => (
          <option key={genre} value={genre}>
            {genre}
          </option>
        ))}
      </FilterSelect>

      {hasAnimeFilters(state) ? (
        <button
          type="button"
          onClick={onReset}
          className="mb-1 inline-flex items-center gap-1.5 text-caption font-medium text-muted transition-colors hover:text-text"
        >
          <X size={13} aria-hidden="true" />
          {strings.anime.filters.clear}
        </button>
      ) : null}
    </div>
  );
}
