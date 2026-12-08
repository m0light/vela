import { act, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setActiveLanguage } from '@/lib/i18n';
import { stringsAr } from '@/lib/i18n/strings.ar';
import { strings } from '@/lib/strings';
import { renderWithProviders } from '@/test/render';
import { AnimeFilterBar } from './anime-filter-bar';
import { emptyAnimeState } from './anime-filters';

afterEach(() => {
  vi.useRealTimers();
  setActiveLanguage('en');
});

describe('AnimeFilterBar', () => {
  it('reports select changes', async () => {
    const onChange = vi.fn();
    renderWithProviders(
      <AnimeFilterBar state={emptyAnimeState()} onChange={onChange} onReset={vi.fn()} />,
    );

    await userEvent.selectOptions(screen.getByLabelText(strings.anime.filters.format), 'TV');
    expect(onChange).toHaveBeenCalledWith({ format: 'TV' });
  });

  it('debounces the search box', () => {
    vi.useFakeTimers();
    const onChange = vi.fn();
    renderWithProviders(
      <AnimeFilterBar state={emptyAnimeState()} onChange={onChange} onReset={vi.fn()} />,
    );

    fireEvent.change(screen.getByLabelText(strings.anime.search), {
      target: { value: 'frieren' },
    });
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(onChange).toHaveBeenCalledWith({ q: 'frieren' });
  });

  function SearchHarness(): React.JSX.Element {
    const [state, setState] = useState(emptyAnimeState());
    return (
      <>
        <AnimeFilterBar
          state={state}
          onChange={(patch) => setState((current) => ({ ...current, ...patch }))}
          onReset={() => setState(emptyAnimeState())}
        />
        <span data-testid="query">{state.q ?? ''}</span>
      </>
    );
  }

  it('keeps a trailing space while the debounced query is committed', () => {
    vi.useFakeTimers();
    renderWithProviders(<SearchHarness />);
    const input = screen.getByLabelText(strings.anime.search);

    fireEvent.change(input, { target: { value: 'one ' } });
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(input).toHaveValue('one ');

    fireEvent.change(input, { target: { value: 'one piece' } });
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(screen.getByTestId('query')).toHaveTextContent('one piece');
  });

  it('reads filter labels from the active language at render time', () => {
    setActiveLanguage('ar');
    renderWithProviders(
      <AnimeFilterBar state={emptyAnimeState()} onChange={vi.fn()} onReset={vi.fn()} />,
    );

    expect(screen.getByRole('option', { name: stringsAr.anime.sorts.popular })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: stringsAr.anime.formats.tv })).toBeInTheDocument();
    expect(
      screen.getByRole('option', { name: stringsAr.anime.statuses.airing }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('option', { name: stringsAr.anime.seasons.winter }),
    ).toBeInTheDocument();
  });

  it('shows the reset action only when filters are active', () => {
    const { rerender } = renderWithProviders(
      <AnimeFilterBar state={emptyAnimeState()} onChange={vi.fn()} onReset={vi.fn()} />,
    );
    expect(screen.queryByRole('button', { name: strings.anime.filters.clear })).toBeNull();

    rerender(
      <AnimeFilterBar
        state={{ sort: 'POPULARITY_DESC', format: 'TV' }}
        onChange={vi.fn()}
        onReset={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: strings.anime.filters.clear })).toBeInTheDocument();
  });
});
