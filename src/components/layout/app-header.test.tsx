import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { strings } from '@/lib/strings';
import { useUiStore } from '@/lib/stores/ui';
import { renderWithProviders } from '@/test/render';
import { AppHeader } from './app-header';

function renderHeader(path = '/'): void {
  renderWithProviders(
    <Routes>
      <Route
        path="*"
        element={
          <>
            <AppHeader />
            <main id="main-content" />
          </>
        }
      />
    </Routes>,
    { route: path },
  );
}

describe('AppHeader', () => {
  beforeEach(() => {
    useUiStore.setState({ paletteOpen: false });
  });

  it('marks the current destination', () => {
    renderHeader('/movies');

    expect(screen.getByRole('link', { name: strings.nav.movies })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('link', { name: strings.nav.home })).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('opens the command palette from the search control', async () => {
    renderHeader();
    const [search] = screen.getAllByRole('button', { name: strings.nav.search });
    if (!search) throw new Error('search control missing');

    await userEvent.click(search);

    expect(useUiStore.getState().paletteOpen).toBe(true);
  });

  it('shows the search pill and the icon button on opposite sides of lg', () => {
    renderHeader();
    const [pill, icon] = screen.getAllByRole('button', { name: strings.nav.search });
    if (!pill || !icon) throw new Error('search controls missing');

    expect(pill).toHaveClass('lg:flex');
    expect(icon).toHaveClass('lg:hidden');
  });

  it('keeps every destination reachable from the compact menu', async () => {
    renderHeader('/tv');
    await userEvent.click(screen.getByRole('button', { name: strings.nav.primary }));

    const menu = await screen.findByRole('menu');
    expect(within(menu).getByRole('menuitem', { name: strings.nav.movies })).toBeInTheDocument();
    expect(within(menu).getByRole('menuitem', { name: strings.nav.tv })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(menu).getByRole('menuitem', { name: strings.nav.anime })).toBeInTheDocument();
  });

  it('opens the compact menu below the bar', async () => {
    renderHeader('/tv');
    await userEvent.click(screen.getByRole('button', { name: strings.nav.primary }));

    expect(await screen.findByRole('menu')).toHaveAttribute('data-side', 'bottom');
  });

  it('links the brand home', () => {
    renderHeader('/movies');

    expect(screen.getByRole('link', { name: strings.app.name })).toHaveAttribute('href', '/');
  });

  it('sends the account control to profiles', () => {
    renderHeader('/movies');

    expect(screen.getByRole('link', { name: strings.nav.settings })).toHaveAttribute(
      'href',
      '/settings?tab=profiles',
    );
  });

  it('renders the account control before a profile resolves', () => {
    renderHeader();

    expect(screen.getByRole('link', { name: strings.nav.settings })).toBeInTheDocument();
  });
});
