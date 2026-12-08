import { chromium } from '@playwright/test';

/** Tries the general-provider profile on device and prints the matrix (dev tool). */

const [tmdbId, title, year] = process.argv.slice(2);
if (!tmdbId || !title) {
  console.error('usage: node scripts/mobile-provider-try.mjs <tmdbId> <title> [year]');
  process.exit(1);
}

const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
const page = browser.contexts().flatMap((context) => context.pages())[0];
if (!page) {
  console.error('No WebView page found on the CDP endpoint.');
  process.exit(1);
}
page.setDefaultTimeout(600_000);

await page.evaluate(() => {
  window.location.hash = '#/dev/providers';
});
await page.waitForTimeout(500);

const inputs = page.locator('input');
await inputs.nth(0).fill(tmdbId);
await inputs.nth(1).fill(title);
if (year !== undefined) await inputs.nth(2).fill(year);

await page.getByRole('button', { name: 'Run matrix' }).click();
await page.getByRole('button', { name: 'Running…' }).waitFor({ state: 'visible', timeout: 30_000 });
await page.getByRole('button', { name: 'Run matrix' }).waitFor({ state: 'visible', timeout: 600_000 });
await page.waitForTimeout(500);

const rows = await page.locator('tbody tr').allInnerTexts();
for (const row of rows) {
  if (row.startsWith('vidspark') || row.startsWith('vsembed') || row.startsWith('vidy')) {
    console.log(row.replace(/\n+/g, ' | '));
  }
}
const errors = await page.locator('p.text-danger').allInnerTexts();
for (const error of errors) console.log(`error: ${error}`);
await browser.close();
