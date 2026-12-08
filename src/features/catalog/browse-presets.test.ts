import { describe, expect, it } from 'vitest';
import { strings } from '@/lib/strings';
import { emptyBrowseState, updateBrowseState } from './browse-filters';
import { applyBrowsePreset, browsePresets } from './browse-presets';

describe('browse presets', () => {
  it('offers film and series views with different filters', () => {
    const movies = browsePresets('movie');
    const series = browsePresets('tv');

    expect(movies.map((preset) => preset.label)).toContain(strings.browse.presets.short);
    expect(series.map((preset) => preset.label)).toContain(strings.browse.presets.binge);
    expect(series.some((preset) => preset.patch.status === 0)).toBe(true);
    expect(movies.some((preset) => preset.patch.runtimeMax === 90)).toBe(true);
  });

  it('replaces the previous filters instead of layering on top', () => {
    const current = updateBrowseState(emptyBrowseState(), {
      genres: [28],
      providers: [8],
      rating: 9,
      hideSeen: true,
    });
    const preset = browsePresets('movie').find((entry) => entry.id === 'short');
    if (!preset) throw new Error('expected the short preset');

    const next = applyBrowsePreset(current, preset);
    expect(next.genres).toEqual([]);
    expect(next.providers).toEqual([]);
    expect(next.rating).toBe(7);
    expect(next.runtimeMax).toBe(90);
    expect(next.sort).toBe('top');
    // View toggles are preferences, not filters, so they survive.
    expect(next.hideSeen).toBe(true);
  });
});
