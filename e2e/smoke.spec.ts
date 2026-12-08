import { expect, test } from '@playwright/test';

test('home renders a non-empty root with a main landmark or heading', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#root')).not.toBeEmpty();
  await expect(page.locator('main, h1').first()).toBeVisible({ timeout: 10_000 });
});

test('the settings route renders the Settings label', async ({ page }) => {
  await page.goto('/#/settings');
  await expect(page.getByText('Settings').first()).toBeVisible({ timeout: 10_000 });
});
