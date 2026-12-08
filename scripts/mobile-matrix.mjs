import { chromium } from '@playwright/test';

/** Runs the on-device provider matrix and prints the result (developer tool). */

const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
const page = browser.contexts().flatMap((context) => context.pages())[0];
if (!page) {
  console.error('No WebView page found on the CDP endpoint.');
  process.exit(1);
}
page.setDefaultTimeout(600_000);

const errors = [];
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(message.text());
});
page.on('pageerror', (error) => errors.push(error.message));

await page.evaluate(() => {
  window.location.hash = '#/dev/providers';
});
await page.waitForTimeout(500);
await page.getByRole('button', { name: 'Run matrix' }).click();
await page.getByRole('button', { name: 'Running…' }).waitFor({ state: 'visible', timeout: 30_000 });
await page.getByRole('button', { name: 'Run matrix' }).waitFor({ state: 'visible', timeout: 600_000 });

await page.waitForTimeout(1000);
console.log(await page.locator('body').innerText());
await page.screenshot({ path: process.argv[2] ?? 'vela-matrix.png', fullPage: true });
if (errors.length > 0) {
  console.log('\nConsole errors:');
  for (const error of errors) console.log(error);
}
await browser.close();
