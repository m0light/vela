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

test('keeps the header clear of the C mark and search at 320 px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto('/');
  await expect(page.locator('[data-header]')).toBeVisible({ timeout: 10_000 });

  const boxes = await page.evaluate(() => {
    const header = document.querySelector<HTMLElement>('[data-header]');
    if (!header) throw new Error('header missing');
    const rect = (element: Element | null): DOMRect | null =>
      element ? element.getBoundingClientRect() : null;
    const search = Array.from(header.querySelectorAll<HTMLButtonElement>('button')).find(
      (button) => button.getBoundingClientRect().width > 0,
    );
    return {
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      brand: rect(header.querySelector('a[aria-label="CeeMax"]')),
      nav: rect(header.querySelector('nav')),
      search: rect(search ?? null),
      avatar: rect(header.querySelector('a[href*="settings"]')),
    };
  });

  expect(boxes.scrollWidth).toBeLessThanOrEqual(boxes.innerWidth);
  if (!boxes.brand || !boxes.nav || !boxes.search || !boxes.avatar) {
    throw new Error('header controls missing');
  }
  expect(boxes.brand.right).toBeLessThanOrEqual(boxes.nav.left + 0.5);
  expect(boxes.nav.right).toBeLessThanOrEqual(boxes.search.left + 0.5);
  expect(boxes.search.right).toBeLessThanOrEqual(boxes.avatar.left + 0.5);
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
