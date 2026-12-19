import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { strings } from '@/lib/strings';
import { renderWithProviders } from '@/test/render';
import { MobileNav } from './mobile-nav';
import { primaryNav } from './navigation';

function renderMobileNav(path = '/'): HTMLElement {
  renderWithProviders(<MobileNav />, { route: path });
  const bar = document.querySelector<HTMLElement>('[data-mobile-nav]');
  if (!bar) throw new Error('mobile navigation missing');
  return bar;
}

describe('MobileNav', () => {
  it('shows above the shell only below md and lists every primary destination', () => {
    const bar = renderMobileNav('/movies');
    const nav = within(bar).getByRole('navigation', { name: strings.nav.primary });

    expect(bar).toHaveClass('md:hidden');
    for (const item of primaryNav()) {
      expect(within(nav).getByRole('link', { name: item.label })).toBeInTheDocument();
    }
  });

  it('marks the current destination and moves the active tab on navigation', async () => {
    const user = userEvent.setup();
    const bar = renderMobileNav('/tv');
    const nav = within(bar).getByRole('navigation', { name: strings.nav.primary });
    const tv = within(nav).getByRole('link', { name: strings.nav.tv });
    const movies = within(nav).getByRole('link', { name: strings.nav.movies });

    expect(tv).toHaveAttribute('aria-current', 'page');
    expect(movies).not.toHaveAttribute('aria-current');

    await user.click(movies);

    expect(within(nav).getByRole('link', { name: strings.nav.movies })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('link', { name: strings.nav.home })).not.toHaveAttribute(
      'aria-current',
    );
  });
});
