import { chromium } from '@playwright/test';

/** Opens playback and reports the subtitle menu contents (developer tool). */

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

await page.evaluate(() => {
  window.location.hash = '#/title/movie/550';
});
await page.waitForTimeout(2000);

const buttons = await page.locator('button[aria-label]').evaluateAll((nodes) =>
  nodes.map((node) => node.getAttribute('aria-label')),
);
console.log('buttons before:', JSON.stringify(buttons));

const play = page
  .getByRole('button', { name: /Resume|Play|استئناف|تشغيل/ })
  .first();
await play.click();
await page.waitForTimeout(12_000);

const playerButtons = await page.locator('.vela-player button').evaluateAll((nodes) =>
  nodes.map((node) => ({
    label: node.getAttribute('aria-label'),
    text: node.textContent?.trim().slice(0, 60),
  })),
);
console.log('player buttons:', JSON.stringify(playerButtons, null, 2));

const subtitlesButton = page
  .locator('.vela-player')
  .getByRole('button', { name: /Subtitles|الترجمة/ })
  .first();
if ((await subtitlesButton.count()) > 0) {
  await subtitlesButton.click();
  await page.waitForTimeout(8000);
  console.log('\n--- subtitles menu ---');
  console.log(await page.locator('.vela-player').innerText());
} else {
  console.log('no captions button found');
}

console.log('\n--- errors ---');
for (const error of errors.slice(-20)) console.log(error);
await page.screenshot({ path: process.argv[2] ?? 'vela-subs.png' });
await browser.close();
