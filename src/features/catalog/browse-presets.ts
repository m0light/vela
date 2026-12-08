import { strings } from '@/lib/strings';
import type { MediaType } from '@/lib/types';
import { emptyBrowseState, updateBrowseState, type BrowseState } from './browse-filters';

export interface BrowsePreset {
  id: string;
  label: string;
  patch: Partial<BrowseState>;
}

/**
 * Curated one-tap views. Each replaces the current filters with a coherent
 * combination instead of toggling a single facet, so the result never depends
 * on what happened to be selected before.
 */
export function browsePresets(type: MediaType): BrowsePreset[] {
  const year = new Date().getFullYear();
  if (type === 'movie') {
    return [
      {
        id: 'short',
        label: strings.browse.presets.short,
        patch: { runtimeMax: 90, rating: 7, sort: 'top' },
      },
      {
        id: 'nineties',
        label: strings.browse.presets.nineties,
        patch: { decade: 1990, rating: 7, sort: 'top' },
      },
      {
        id: 'fresh',
        label: strings.browse.presets.fresh,
        patch: { year, sort: 'newest' },
      },
      {
        id: 'acclaim',
        label: strings.browse.presets.acclaim,
        patch: { rating: 8, minVotes: 5000, sort: 'top' },
      },
    ];
  }

  return [
    {
      id: 'returning',
      label: strings.browse.presets.returning,
      patch: { status: 0, rating: 7 },
    },
    {
      id: 'binge',
      label: strings.browse.presets.binge,
      patch: { status: 3, seriesType: 4, rating: 7 },
    },
    {
      id: 'prestige',
      label: strings.browse.presets.prestige,
      patch: { rating: 8, minVotes: 5000, sort: 'top' },
    },
    {
      id: 'fresh',
      label: strings.browse.presets.newShows,
      patch: { year, sort: 'newest' },
    },
  ];
}

/** Applies a preset to a clean slate while keeping the view toggles. */
export function applyBrowsePreset(current: BrowseState, preset: BrowsePreset): BrowseState {
  const base = updateBrowseState(emptyBrowseState(), preset.patch);
  return {
    ...base,
    hideSeen: current.hideSeen,
    hideDisliked: current.hideDisliked,
  };
}
