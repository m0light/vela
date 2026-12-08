import { chromium } from '@playwright/test';

/** Dumps the home page, console errors and failed requests (developer tool). */

const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
const page = browser.contexts().flatMap((context) => context.pages())[0];
if (!page) {
  console.error('No WebView page found on the CDP endpoint.');
  process.exit(1);
}
page.setDefaultTimeout(120_000);

const errors = [];
page.on('console', (message) => {
  if (message.type() === 'error' || message.type() === 'warning') {
    errors.push(`[${message.type()}] ${message.text()}`);
  }
});
page.on('pageerror', (error) => errors.push(`[pageerror] ${error.message}`));
page.on('requestfailed', (request) => {
  errors.push(`[requestfailed] ${request.url()} ${request.failure()?.errorText ?? ''}`);
});

await page.evaluate(() => {
  window.location.hash = '#/';
});
await page.waitForTimeout(6000);

console.log(await page.locator('body').innerText());
await page.screenshot({ path: process.argv[2] ?? 'vela-home.png' });
console.log('\n--- errors ---');
for (const error of errors) console.log(error);
await browser.close();
