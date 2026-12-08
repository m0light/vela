import { chromium } from '@playwright/test';

/** Opens a title, starts playback, and reports the player surface (dev tool). */

const [type = 'movie', id = '550'] = process.argv.slice(2);
const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
const page = browser.contexts().flatMap((context) => context.pages())[0];
if (!page) {
  console.error('No WebView page found on the CDP endpoint.');
  process.exit(1);
}
page.setDefaultTimeout(120_000);

const errors = [];
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(message.text());
});
page.on('pageerror', (error) => errors.push(error.message));

await page.evaluate(({ type, id }) => {
  window.location.hash = `#/title/${type}/${id}`;
}, { type, id });
await page.waitForTimeout(1500);
await page.getByRole('button', { name: 'Play' }).first().click();
await page.waitForTimeout(12_000);

const state = await page.evaluate(() => {
  const video = document.querySelector('video');
  const iframe = document.querySelector('iframe');
  return {
    iframe: iframe?.getAttribute('src') ?? null,
    video: video
      ? {
          currentTime: video.currentTime,
          duration: video.duration,
          paused: video.paused,
          readyState: video.readyState,
          error: video.error?.message ?? null,
        }
      : null,
    body: document.body.innerText.slice(0, 1200),
  };
});
console.log(JSON.stringify(state, null, 2));
if (errors.length > 0) {
  console.log('\nConsole errors:');
  for (const error of errors) console.log(error);
}
await page.screenshot({ path: process.argv[4] ?? 'vela-play.png' });
await browser.close();
