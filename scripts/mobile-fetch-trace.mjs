import { chromium } from '@playwright/test';

/** Traces fetch calls that escape the app origin (developer tool). */

const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
const page = browser.contexts().flatMap((context) => context.pages())[0];
if (!page) {
  console.error('No WebView page found on the CDP endpoint.');
  process.exit(1);
}
page.setDefaultTimeout(120_000);
page.on('console', (message) => {
  console.log(`[console.${message.type()}] ${message.text()}`);
});

await page.evaluate(() => {
  const original = window.fetch;
  window.fetch = function tracedFetch(input, init) {
    const url =
      typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url.includes('localhost') && /\.m3u8|\.m4s|\.mpd/.test(url)) {
      console.log(`LOCALHOST FETCH ${url}\n${new Error('trace').stack ?? ''}`);
    }
    return original.call(this, input, init);
  };
  window.location.hash = '#/title/movie/550';
});
await page.waitForTimeout(1500);
await page.getByRole('button', { name: 'Play' }).first().click();
await page.waitForTimeout(15_000);

await browser.close();
