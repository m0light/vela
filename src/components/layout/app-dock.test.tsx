import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { strings } from '@/lib/strings';
import { useUiStore } from '@/lib/stores/ui';
import { renderWithProviders } from '@/test/render';
import { AppDock } from './app-dock';

function renderDock(path = '/'): void {
  renderWithProviders(
    <Routes>
      <Route
        path="*"
        element={
          <>
            <AppDock />
            <main id="main-content" />
          </>
        }
      />
    </Routes>,
    { route: path },
  );
}

describe('AppDock', () => {
  beforeEach(() => {
    useUiStore.setState({ paletteOpen: false });
  });

  it('marks the current destination', () => {
    renderDock('/movies');

    expect(screen.getByRole('link', { name: strings.nav.movies })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('link', { name: strings.nav.home })).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('opens the command palette from the search control', async () => {
    renderDock();
    const [search] = screen.getAllByRole('button', { name: strings.nav.search });
    if (!search) throw new Error('search control missing');

    await userEvent.click(search);

    expect(useUiStore.getState().paletteOpen).toBe(true);
  });

  it('keeps every destination reachable from the compact menu', async () => {
    renderDock('/tv');
    await userEvent.click(screen.getByRole('button', { name: strings.nav.primary }));

    const menu = await screen.findByRole('menu');
    expect(within(menu).getByRole('menuitem', { name: strings.nav.movies })).toBeInTheDocument();
    expect(within(menu).getByRole('menuitem', { name: strings.nav.tv })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(menu).getByRole('menuitem', { name: strings.nav.anime })).toBeInTheDocument();
  });
});
