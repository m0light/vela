import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { strings } from '@/lib/strings';
import { useUiStore } from '@/lib/stores/ui';
import { renderWithProviders } from '@/test/render';
import { AppHeader } from './app-header';
import { primaryNav } from './navigation';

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

  it('keeps every destination in the header bar from md up', () => {
    renderHeader('/tv');
    const nav = screen.getByRole('navigation', { name: strings.nav.primary });

    expect(nav).toHaveClass('hidden');
    expect(nav).toHaveClass('md:block');
    for (const item of primaryNav()) {
      expect(within(nav).getByRole('link', { name: item.label })).toBeInTheDocument();
    }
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
