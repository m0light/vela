import { afterEach, describe, expect, it } from 'vitest';
import { emptyBrowseState } from './browse-filters';
import {
  loadSavedViews,
  removeSavedView,
  saveBrowseView,
  stateFromSavedView,
} from './browse-views';

afterEach(() => {
  window.localStorage.clear();
});

describe('saved browse views', () => {
  it('saves, loads and applies a view', () => {
    const state = { ...emptyBrowseState(), genres: [18], rating: 8, decade: 1990 };

    const saved = saveBrowseView('movie', '  Sunday drama  ', state);
    expect(saved).toHaveLength(1);
    expect(saved[0]?.name).toBe('Sunday drama');
    expect(loadSavedViews('movie')).toHaveLength(1);

    const view = loadSavedViews('movie')[0];
    if (!view) throw new Error('expected a saved view');
    expect(stateFromSavedView(view, 'movie')).toMatchObject({
      genres: [18],
      rating: 8,
      decade: 1990,
    });
  });

  it('keeps one view per filter combination', () => {
    const state = { ...emptyBrowseState(), rating: 8 };
    saveBrowseView('movie', 'First name', state);
    const saved = saveBrowseView('movie', 'Second name', state);

    expect(saved).toHaveLength(1);
    expect(saved[0]?.name).toBe('Second name');
  });

  it('keeps movies and series apart', () => {
    saveBrowseView('movie', 'Movies', { ...emptyBrowseState(), rating: 8 });
    saveBrowseView('tv', 'Series', { ...emptyBrowseState(), rating: 7 });

    expect(loadSavedViews('movie').map((view) => view.name)).toEqual(['Movies']);
    expect(loadSavedViews('tv').map((view) => view.name)).toEqual(['Series']);
  });

  it('removes a view by id', () => {
    const saved = saveBrowseView('movie', 'Temporary', { ...emptyBrowseState(), rating: 8 });
    const id = saved[0]?.id;
    if (!id) throw new Error('expected an id');

    expect(removeSavedView('movie', id)).toEqual([]);
    expect(loadSavedViews('movie')).toEqual([]);
  });

  it('caps the list at eight views', () => {
    for (let index = 0; index < 10; index += 1) {
      saveBrowseView('movie', `View ${index}`, { ...emptyBrowseState(), year: 1990 + index });
    }
    const saved = loadSavedViews('movie');
    expect(saved).toHaveLength(8);
    expect(saved[0]?.name).toBe('View 9');
  });

  it('ignores corrupt storage instead of breaking the page', () => {
    window.localStorage.setItem('vela.browse-views.movie', '{not json');
    expect(loadSavedViews('movie')).toEqual([]);

    window.localStorage.setItem('vela.browse-views.movie', JSON.stringify([{ id: 1 }]));
    expect(loadSavedViews('movie')).toEqual([]);
  });
});
