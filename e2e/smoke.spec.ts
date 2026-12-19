import { expect, test, type Page } from '@playwright/test';

const PROFILE = {
  id: 1,
  name: 'Me',
  avatar: 'default',
  isKids: false,
  createdAt: '2026-01-01T00:00:00.000Z',
};

function progress(tmdbId: number, positionSeconds: number): Record<string, unknown> {
  return {
    profileId: 1,
    mediaType: 'movie',
    tmdbId,
    season: 0,
    episode: 0,
    positionSeconds,
    durationSeconds: 600,
    updatedAt: '2026-12-09T00:00:00.000Z',
  };
}

async function seedHome(page: Page, progressRows: Record<string, unknown>[]): Promise<void> {
  await page.addInitScript(
    (db) => {
      window.localStorage.setItem('vela.dev.db', JSON.stringify(db));
    },
    {
      profiles: [PROFILE],
      settings: { onboardingComplete: 'true', appLanguage: '"en"' },
      progress: progressRows,
      nextProfileId: 2,
      nextHistoryId: 1,
    },
  );
}

test('home renders a non-empty root with a main landmark or heading', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#root')).not.toBeEmpty();
  await expect(page.locator('main, h1').first()).toBeVisible({ timeout: 10_000 });
});

test('the settings route renders the Settings label', async ({ page }) => {
  await page.goto('/#/settings');
  await expect(page.getByText('Settings').first()).toBeVisible({ timeout: 10_000 });
});

test('docks navigation at the bottom and keeps header controls clear at 320 px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto('/');
  await expect(page.locator('[data-header]')).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('[data-mobile-nav]')).toBeVisible({ timeout: 10_000 });

  const layout = await page.evaluate(() => {
    const header = document.querySelector<HTMLElement>('[data-header]');
    const mobileNav = document.querySelector<HTMLElement>('[data-mobile-nav]');
    if (!header || !mobileNav) throw new Error('header or mobile navigation missing');
    const rect = (element: Element | null): DOMRect | null =>
      element ? element.getBoundingClientRect() : null;
    const search = Array.from(header.querySelectorAll<HTMLButtonElement>('button')).find(
      (button) => button.getBoundingClientRect().width > 0,
    );
    const headerNav = header.querySelector<HTMLElement>('nav');
    const links = Array.from(mobileNav.querySelectorAll<HTMLAnchorElement>('a'));
    return {
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      brand: rect(header.querySelector('a[aria-label="CeeMax"]')),
      headerNavDisplay: headerNav ? window.getComputedStyle(headerNav).display : null,
      search: rect(search ?? null),
      avatar: rect(header.querySelector('a[href*="settings"]')),
      mobileNav: rect(mobileNav),
      links: links.map((link) => ({
        rect: rect(link),
        active: link.getAttribute('aria-current'),
      })),
    };
  });

  expect(layout.scrollWidth).toBeLessThanOrEqual(layout.innerWidth);
  if (!layout.brand || !layout.search || !layout.avatar || !layout.mobileNav) {
    throw new Error('header or navigation controls missing');
  }
  expect(layout.headerNavDisplay).toBe('none');
  expect(layout.brand.right).toBeLessThanOrEqual(layout.search.left + 0.5);
  expect(layout.search.right).toBeLessThanOrEqual(layout.avatar.left + 0.5);
  expect(layout.avatar.right).toBeLessThanOrEqual(layout.innerWidth);
  expect(layout.mobileNav.left).toBeCloseTo(0, 0);
  expect(layout.mobileNav.right).toBeCloseTo(layout.innerWidth, 0);
  expect(layout.mobileNav.bottom).toBeCloseTo(layout.innerHeight, 0);
  expect(layout.links).toHaveLength(5);
  for (const link of layout.links) {
    if (!link.rect) throw new Error('mobile navigation link missing');
    expect(link.rect.width).toBeGreaterThanOrEqual(44);
    expect(link.rect.height).toBeGreaterThanOrEqual(44);
    expect(link.rect.bottom).toBeLessThanOrEqual(layout.innerHeight);
  }
  expect(layout.links.filter((link) => link.active === 'page')).toHaveLength(1);
});

test('keeps primary navigation in the header from md up', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.goto('/');

  await expect(page.locator('[data-header] nav')).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('[data-mobile-nav]')).toBeHidden();
});

test('keeps a long hero title below the header in the split band', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 800 });
  await seedHome(page, [progress(-9001, 120), progress(-9002, 500), progress(-9003, 300)]);
  await page.goto('/');

  const panel = page.locator('[data-home-continue="panel"]');
  await expect(panel.getByRole('link', { name: /The General/ })).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('[aria-label="Featured"] h2')).toBeVisible({ timeout: 10_000 });

  const result = await page.evaluate(() => {
    const header = document.querySelector<HTMLElement>('[data-header]');
    const heading = document.querySelector<HTMLElement>('[aria-label="Featured"] h2');
    if (!header || !heading) throw new Error('hero or header missing');
    heading.textContent =
      'Borat! Cultural Learnings of America for Make Benefit Glorious Nation of Kazakhstan';
    return {
      headingTop: heading.getBoundingClientRect().top,
      headerBottom: header.getBoundingClientRect().bottom,
    };
  });

  expect(result.headingTop).toBeGreaterThanOrEqual(result.headerBottom);
});

test('gives the split band cinematic 2:1 proportions at 1920', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await seedHome(page, [
    progress(-9001, 120),
    progress(-9002, 500),
    progress(-9003, 300),
    progress(-9004, 180),
  ]);
  await page.goto('/');

  const panel = page.locator('[data-home-continue="panel"]');
  await expect(panel.getByRole('link', { name: /The General/ })).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('[aria-label="Featured"]')).toBeVisible({ timeout: 10_000 });

  const metrics = await page.evaluate(() => {
    const header = document.querySelector<HTMLElement>('[data-header]');
    const hero = document.querySelector<HTMLElement>('[aria-label="Featured"]');
    const panel = document.querySelector<HTMLElement>('[data-home-continue="panel"]');
    const pause = hero?.querySelector<HTMLElement>('button[aria-label="Pause slideshow"]');
    if (!header || !hero || !panel || !pause) {
      throw new Error('header, hero, panel or controls missing');
    }
    const panelHeading = panel.querySelector<HTMLElement>('h2');
    if (!panelHeading) throw new Error('continue heading missing');
    const headerRect = header.getBoundingClientRect();
    const heroRect = hero.getBoundingClientRect();
    const panelRect = panel.getBoundingClientRect();
    const controlRect = pause.getBoundingClientRect();
    return {
      header: { bottom: headerRect.bottom },
      hero: {
        width: heroRect.width,
        height: heroRect.height,
        top: heroRect.top,
        left: heroRect.left,
      },
      panel: { width: panelRect.width, height: panelRect.height },
      heading: { top: panelHeading.getBoundingClientRect().top },
      control: { top: controlRect.top, left: controlRect.left },
      rowLinks: panel.querySelectorAll('a[href*="/title/"]').length,
    };
  });

  expect(metrics.panel.width / metrics.hero.width).toBeGreaterThan(0.4);
  expect(metrics.panel.width / metrics.hero.width).toBeLessThan(0.6);
  expect(metrics.hero.height / metrics.hero.width).toBeGreaterThan(0.45);
  expect(metrics.hero.height / metrics.hero.width).toBeLessThan(0.55);
  expect(metrics.panel.height).toBeCloseTo(metrics.hero.height, 0);
  expect(metrics.hero.top).toBeGreaterThanOrEqual(metrics.header.bottom);
  expect(Math.abs(metrics.hero.top - metrics.heading.top)).toBeLessThanOrEqual(2);
  expect(metrics.control.top).toBeLessThan(metrics.hero.top + 160);
  expect(metrics.control.left).toBeLessThan(metrics.hero.left + 220);
  expect(metrics.rowLinks).toBe(4);
});

test('gives the hero the full width when there is no progress', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 800 });
  await seedHome(page, []);
  await page.goto('/');

  const hero = page.locator('[aria-label="Featured"]').first();
  await expect(hero).toBeVisible({ timeout: 10_000 });
  const widths = await hero.evaluate((element) => ({
    hero: element.getBoundingClientRect().width,
    viewport: window.innerWidth,
  }));

  expect(widths.hero).toBeGreaterThanOrEqual(widths.viewport - 1);
});
