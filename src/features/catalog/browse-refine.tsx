import {
  Ban,
  CalendarRange,
  ChevronDown,
  ChevronUp,
  Globe,
  Languages,
  Network as NetworkIcon,
  Radio,
  Save,
  SlidersHorizontal,
  Sparkles,
  Star,
  Tags,
  Timer,
  Tv,
  Vote,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { Button, Input } from '@/components/ui';
import { strings } from '@/lib/strings';
import type { Genre, MediaType, WatchProviderOption } from '@/lib/types';
import {
  countryLabel,
  decadeLabel,
  languageLabel,
  minVotesLabel,
  runtimeLabel,
  tvStatusLabel,
  tvTypeLabel,
} from './browse-labels';
import { FilterChip, FilterSelect, YearInput } from './browse-controls';
import { decadeOptions, type BrowseState } from './browse-filters';
import {
  COUNTRY_CODES,
  LANGUAGE_CODES,
  MIN_VOTE_VALUES,
  MOVIE_RUNTIME_VALUES,
  RATING_VALUES,
  TV_NETWORKS,
  TV_RUNTIME_VALUES,
  TV_STATUS_VALUES,
  TV_TYPE_VALUES,
  isCountryCode,
  isLanguageCode,
  isTvStatusKey,
  isTvTypeKey,
  type TvStatusKey,
  type TvTypeKey,
} from './browse-options';
import { browsePresets, type BrowsePreset } from './browse-presets';
import type { SavedBrowseView } from './browse-views';

interface BrowseRefineProps {
  type: MediaType;
  state: BrowseState;
  genres: readonly Genre[];
  providers: readonly WatchProviderOption[];
  imdbConfigured: boolean;
  activeCount: number;
  savedViews: readonly SavedBrowseView[];
  onChange: (patch: Partial<BrowseState>) => void;
  onReset: () => void;
  onApplyPreset: (preset: BrowsePreset) => void;
  onApplyView: (view: SavedBrowseView) => void;
  onSaveView: (name: string) => void;
  onDeleteView: (id: string) => void;
}

export function BrowseRefine({
  type,
  state,
  genres,
  providers,
  imdbConfigured,
  activeCount,
  savedViews,
  onChange,
  onReset,
  onApplyPreset,
  onApplyView,
  onSaveView,
  onDeleteView,
}: BrowseRefineProps): React.JSX.Element {
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState('');
  const [expanded, setExpanded] = useState(activeCount > 0);
  const presets = browsePresets(type);
  const runtimeValues = type === 'movie' ? MOVIE_RUNTIME_VALUES : TV_RUNTIME_VALUES;

  const submitView = (): void => {
    onSaveView(name);
    setName('');
    setSaving(false);
  };

  return (
    <div className="mb-8 border-y border-border py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-caption font-medium text-muted">
          <SlidersHorizontal size={13} aria-hidden="true" />
          {strings.browse.filters}
          {activeCount > 0 ? (
            <span className="text-faint">
              · {strings.browse.filtersApplied.replace('{count}', String(activeCount))}
            </span>
          ) : null}
          {imdbConfigured ? <span className="text-faint">· {strings.title.imdb}</span> : null}
        </p>
        <div className="flex items-center gap-4">
          {activeCount > 0 ? (
            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center gap-1.5 text-caption font-medium text-muted transition-colors hover:text-text"
            >
              <X size={12} aria-hidden="true" />
              {strings.actions.clearAll}
            </button>
          ) : null}
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((value) => !value)}
            className="inline-flex items-center gap-1.5 text-caption font-medium text-muted transition-colors hover:text-text"
          >
            {expanded ? (
              <ChevronUp size={12} aria-hidden="true" />
            ) : (
              <ChevronDown size={12} aria-hidden="true" />
            )}
            {expanded ? strings.browse.hideFilters : strings.browse.showFilters}
          </button>
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1">
        <span className="inline-flex items-center gap-1.5 text-caption text-faint">
          <Sparkles size={12} aria-hidden="true" />
          {strings.browse.smartPicks}
        </span>
        {presets.map((preset) => (
          <button
            key={preset.id}
            type="button"
            onClick={() => onApplyPreset(preset)}
            className="text-caption font-medium text-muted underline-offset-4 transition-colors hover:text-text hover:underline"
          >
            {preset.label}
          </button>
        ))}
      </div>

      {expanded ? (
        <>
          <div className="mt-4 flex flex-wrap items-end gap-x-6 gap-y-2 border-t border-border pt-3">
            <FilterSelect
              label={imdbConfigured ? strings.browse.imdbRating : strings.browse.rating}
              icon={Star}
              value={state.rating === undefined ? '' : String(state.rating)}
              onChange={(value) => onChange({ rating: value === '' ? undefined : Number(value) })}
              className="min-w-[132px]"
            >
              <option value="">{strings.browse.anyRating}</option>
              {RATING_VALUES.map((value) => (
                <option key={value} value={String(value)}>
                  {value}+
                </option>
              ))}
            </FilterSelect>

            <FilterSelect
              label={strings.browse.minVotes}
              icon={Vote}
              value={state.minVotes === undefined ? '' : String(state.minVotes)}
              onChange={(value) => onChange({ minVotes: value === '' ? undefined : Number(value) })}
              className="min-w-[150px]"
            >
              <option value="">{strings.browse.minVotesAny}</option>
              {MIN_VOTE_VALUES.map((value) => (
                <option key={value} value={String(value)}>
                  {minVotesLabel(value)}
                </option>
              ))}
            </FilterSelect>

            <FilterSelect
              label={strings.browse.runtime}
              icon={Timer}
              value={state.runtimeMax === undefined ? '' : String(state.runtimeMax)}
              onChange={(value) =>
                onChange({ runtimeMax: value === '' ? undefined : Number(value) })
              }
              className="min-w-[142px]"
            >
              <option value="">{strings.browse.runtimeAny}</option>
              {runtimeValues.map((value) => (
                <option key={value} value={String(value)}>
                  {runtimeLabel(value)}
                </option>
              ))}
            </FilterSelect>

            <FilterSelect
              label={strings.browse.decade}
              icon={CalendarRange}
              value={state.decade === undefined ? '' : String(state.decade)}
              onChange={(value) => onChange({ decade: value === '' ? undefined : Number(value) })}
              className="min-w-[130px]"
            >
              <option value="">{strings.browse.decadeAny}</option>
              {decadeOptions(state).map((value) => (
                <option key={value} value={String(value)}>
                  {decadeLabel(value)}
                </option>
              ))}
            </FilterSelect>

            <YearInput
              value={state.year}
              onChange={(value) => {
                const parsed = Number(value);
                onChange({
                  year: value === '' || !Number.isInteger(parsed) ? undefined : parsed,
                });
              }}
            />

            <FilterSelect
              label={strings.browse.language}
              icon={Languages}
              value={state.language ?? ''}
              onChange={(value) =>
                onChange({ language: isLanguageCode(value) ? value : undefined })
              }
              className="min-w-[150px]"
            >
              <option value="">{strings.browse.languageAny}</option>
              {LANGUAGE_CODES.map((code) => (
                <option key={code} value={code}>
                  {languageLabel(code)}
                </option>
              ))}
            </FilterSelect>

            <FilterSelect
              label={strings.browse.country}
              icon={Globe}
              value={state.country ?? ''}
              onChange={(value) => onChange({ country: isCountryCode(value) ? value : undefined })}
              className="min-w-[150px]"
            >
              <option value="">{strings.browse.countryAny}</option>
              {COUNTRY_CODES.map((code) => (
                <option key={code} value={code}>
                  {countryLabel(code)}
                </option>
              ))}
            </FilterSelect>

            <FilterSelect
              label={strings.browse.service}
              icon={Radio}
              value={state.providers[0] === undefined ? '' : String(state.providers[0])}
              onChange={(value) => onChange({ providers: value === '' ? [] : [Number(value)] })}
              className="min-w-[160px]"
            >
              <option value="">{strings.browse.serviceAny}</option>
              {providers.map((provider) => (
                <option key={provider.id} value={String(provider.id)}>
                  {provider.name}
                </option>
              ))}
            </FilterSelect>

            <FilterSelect
              label={strings.browse.notGenre}
              icon={Ban}
              value={state.excludeGenre === undefined ? '' : String(state.excludeGenre)}
              onChange={(value) =>
                onChange({ excludeGenre: value === '' ? undefined : Number(value) })
              }
              className="min-w-[150px]"
            >
              <option value="">{strings.browse.notAnyGenre}</option>
              {genres.map((genre) => (
                <option key={genre.id} value={String(genre.id)}>
                  {`${strings.browse.notGenre}: ${genre.name}`}
                </option>
              ))}
            </FilterSelect>

            {type === 'tv' ? (
              <>
                <FilterSelect
                  label={strings.browse.tvStatus}
                  icon={Tv}
                  value={
                    state.status === undefined
                      ? ''
                      : ((Object.keys(TV_STATUS_VALUES) as TvStatusKey[]).find(
                          (key) => TV_STATUS_VALUES[key] === state.status,
                        ) ?? '')
                  }
                  onChange={(value) =>
                    onChange({ status: isTvStatusKey(value) ? TV_STATUS_VALUES[value] : undefined })
                  }
                  className="min-w-[140px]"
                >
                  <option value="">{strings.browse.tvStatusAny}</option>
                  {(Object.keys(TV_STATUS_VALUES) as TvStatusKey[]).map((key) => (
                    <option key={key} value={key}>
                      {tvStatusLabel(TV_STATUS_VALUES[key])}
                    </option>
                  ))}
                </FilterSelect>

                <FilterSelect
                  label={strings.browse.tvType}
                  icon={Tags}
                  value={
                    state.seriesType === undefined
                      ? ''
                      : ((Object.keys(TV_TYPE_VALUES) as TvTypeKey[]).find(
                          (key) => TV_TYPE_VALUES[key] === state.seriesType,
                        ) ?? '')
                  }
                  onChange={(value) =>
                    onChange({
                      seriesType: isTvTypeKey(value) ? TV_TYPE_VALUES[value] : undefined,
                    })
                  }
                  className="min-w-[150px]"
                >
                  <option value="">{strings.browse.tvTypeAny}</option>
                  {(Object.keys(TV_TYPE_VALUES) as TvTypeKey[]).map((key) => (
                    <option key={key} value={key}>
                      {tvTypeLabel(TV_TYPE_VALUES[key])}
                    </option>
                  ))}
                </FilterSelect>

                <FilterSelect
                  label={strings.browse.network}
                  icon={NetworkIcon}
                  value={state.network === undefined ? '' : String(state.network)}
                  onChange={(value) =>
                    onChange({ network: value === '' ? undefined : Number(value) })
                  }
                  className="min-w-[150px]"
                >
                  <option value="">{strings.browse.networkAny}</option>
                  {TV_NETWORKS.map((network) => (
                    <option key={network.id} value={String(network.id)}>
                      {network.name}
                    </option>
                  ))}
                </FilterSelect>
              </>
            ) : null}
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-1">
            <FilterChip
              pressed={state.hideSeen}
              onClick={() => onChange({ hideSeen: !state.hideSeen })}
            >
              {strings.browse.hideSeen}
            </FilterChip>
            <FilterChip
              pressed={state.hideDisliked}
              onClick={() => onChange({ hideDisliked: !state.hideDisliked })}
            >
              {strings.browse.hideDisliked}
            </FilterChip>
            {state.genres.length > 1 ? (
              <FilterChip
                pressed={state.genreMatch === 'all'}
                onClick={() => onChange({ genreMatch: state.genreMatch === 'all' ? 'any' : 'all' })}
              >
                {state.genreMatch === 'all' ? strings.browse.matchAll : strings.browse.matchAny}
              </FilterChip>
            ) : null}
          </div>

          {savedViews.length > 0 || activeCount > 0 ? (
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border pt-3">
              <span className="text-caption text-faint">{strings.browse.savedViews}</span>
              {savedViews.map((view) => (
                <span key={view.id} className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onApplyView(view)}
                    className="max-w-[220px] truncate text-caption font-medium text-muted underline-offset-4 transition-colors hover:text-text hover:underline"
                  >
                    {view.name}
                  </button>
                  <button
                    type="button"
                    aria-label={`${strings.actions.delete}: ${view.name}`}
                    onClick={() => onDeleteView(view.id)}
                    className="grid size-6 place-items-center rounded-full text-faint transition-colors hover:text-danger"
                  >
                    <X size={11} aria-hidden="true" />
                  </button>
                </span>
              ))}
              {saving ? (
                <form
                  className="flex items-center gap-1.5"
                  onSubmit={(event) => {
                    event.preventDefault();
                    submitView();
                  }}
                >
                  <Input
                    aria-label={strings.browse.viewName}
                    placeholder={strings.browse.viewName}
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    className="h-9 w-40"
                    autoFocus
                  />
                  <Button type="submit" size="sm">
                    {strings.actions.save}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setSaving(false);
                      setName('');
                    }}
                  >
                    {strings.actions.cancel}
                  </Button>
                </form>
              ) : activeCount > 0 ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  title={strings.browse.saveViewHint}
                  onClick={() => setSaving(true)}
                >
                  <Save size={14} aria-hidden="true" />
                  {strings.browse.saveView}
                </Button>
              ) : null}
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
