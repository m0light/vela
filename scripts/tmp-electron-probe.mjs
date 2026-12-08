import { _electron } from '@playwright/test';

const app = await _electron.launch({
  args: ['.', `--user-data-dir=${process.env.APPDATA}\\Vela`],
  env: { ...process.env, VELA_DEV_SERVER_URL: 'http://localhost:1420' },
  timeout: 45_000,
});

const page = await app.firstWindow();
const errors = [];
page.on('pageerror', (error) => errors.push(`PAGEERROR: ${error.stack ?? error.message}`));
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(`CONSOLE: ${message.text()}`);
});

await page.waitForTimeout(10_000);

console.log(errors.slice(0, 12).join('\n\n') || 'NO ERRORS');
console.log('--- TITLE ---');
console.log(await page.title());

const play = page.getByRole('button', { name: /play|resume/i }).first();
if (!(await play.isVisible().catch(() => false))) {
  await page.goto('http://localhost:1420/#/title/movie/550', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(12_000);
}
console.log(
  'BUTTONS',
  (await page.getByRole('button').allInnerTexts()).map((text) => text.replace(/\s+/g, ' ')).slice(0, 12),
);
console.log(
  'LABELS',
  (await page.locator('button[aria-label]').evaluateAll((nodes) =>
    nodes.slice(0, 12).map((node) => node.getAttribute('aria-label')),
  )),
);
if (await play.isVisible().catch(() => false)) {
  await play.click().catch(() => undefined);
  await page.waitForTimeout(25_000);
  console.log('--- AFTER PLAY ---');
  console.log(errors.slice(0, 20).join('\n\n') || 'NO ERRORS');
  const body = await page.locator('body').innerText();
  console.log(body.slice(0, 500));
  console.log('HAS_VIDEO', await page.locator('video').count());
  console.log('HAS_ERROR_BOUNDARY', body.includes('hit a snag'));
} else {
  console.log('NO PLAY BUTTON');
  console.log((await page.locator('body').innerText()).slice(0, 900));
}

await app.close();
