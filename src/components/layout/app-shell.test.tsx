import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, Route, Routes, useNavigate } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { strings } from '@/lib/strings';
import { createTestPlatform, renderWithProviders } from '@/test/render';
import { AppShell } from './app-shell';

function ScrollTestHome(): React.JSX.Element {
  return (
    <div>
      Scroll test home
      <Link to="/scroll-target">Open target</Link>
    </div>
  );
}

function ScrollTarget(): React.JSX.Element {
  const navigate = useNavigate();
  return (
    <div>
      Scroll target
      <button type="button" onClick={() => navigate(-1)}>
        Go back
      </button>
    </div>
  );
}

function renderShell(platform = createTestPlatform(), route = '/') {
  return renderWithProviders(
    <Routes>
      <Route path="/" element={<AppShell />}>
        <Route index element={<div>Home content</div>} />
        <Route path="movies" element={<div>Movies destination</div>} />
        <Route path="settings" element={<div>Settings destination</div>} />
        <Route path="scroll-test" element={<ScrollTestHome />} />
        <Route path="scroll-target" element={<ScrollTarget />} />
      </Route>
    </Routes>,
    { route, platform },
  );
}

describe('AppShell', () => {
  it('opens the persisted start page on a fresh launch at /', async () => {
    const platform = createTestPlatform();
    await platform.db.settings.set('onboardingComplete', 'true');
    await platform.db.settings.set('startPage', '"/movies"');

    renderShell(platform);

    expect(await screen.findByText('Movies destination')).toBeInTheDocument();
  });

  it('opens settings from the header', async () => {
    const user = userEvent.setup();
    renderShell();

    await screen.findByText('Home content');
    await user.click(screen.getByRole('link', { name: strings.nav.settings }));

    expect(await screen.findByText('Settings destination')).toBeInTheDocument();
  });

  it('keeps the header transparent over scrolled content', async () => {
    renderShell();
    await screen.findByText('Home content');
    const main = document.getElementById('main-content');
    const header = document.querySelector<HTMLElement>('[data-header]');
    if (!main) throw new Error('main-content missing');
    if (!header) throw new Error('header missing');
    const surfaces = [
      'bg-surface/90',
      'bg-surface/80',
      'shadow-card',
      'border-b',
      'backdrop-blur-xl',
    ];

    for (const className of surfaces) expect(header).not.toHaveClass(className);

    main.scrollTop = 400;
    fireEvent.scroll(main);
    for (const className of surfaces) expect(header).not.toHaveClass(className);
  });

  it('lays the header over the scroll region', async () => {
    renderShell();
    await screen.findByText('Home content');
    const main = document.getElementById('main-content');
    const header = document.querySelector<HTMLElement>('[data-header]');
    if (!main) throw new Error('main-content missing');
    if (!header) throw new Error('header missing');

    expect(main).toHaveClass('pt-topbar');
    expect(main.contains(header)).toBe(false);
  });

  it('docks the primary navigation under the scroll region on small screens', async () => {
    const user = userEvent.setup();
    renderShell();
    await screen.findByText('Home content');
    const main = document.getElementById('main-content');
    const mobileNav = document.querySelector<HTMLElement>('[data-mobile-nav]');
    if (!main) throw new Error('main-content missing');
    if (!mobileNav) throw new Error('mobile navigation missing');

    expect(mobileNav).toHaveClass('md:hidden');
    expect(main.nextElementSibling).toBe(mobileNav);

    await user.click(within(mobileNav).getByRole('link', { name: strings.nav.movies }));
    expect(await screen.findByText('Movies destination')).toBeInTheDocument();
  });

  it('restores a page scroll position after navigating back', async () => {
    const user = userEvent.setup();
    renderShell(createTestPlatform(), '/scroll-test');
    const main = document.getElementById('main-content');
    if (!main) throw new Error('main-content missing');

    await screen.findByText('Scroll test home');
    main.scrollTop = 640;
    fireEvent.scroll(main);

    await user.click(screen.getByRole('link', { name: 'Open target' }));
    await screen.findByText('Scroll target');

    await user.click(screen.getByRole('button', { name: 'Go back' }));
    await screen.findByText('Scroll test home');
    expect(main.scrollTop).toBe(640);
  });
});
