import { chromium } from '@playwright/test';

const url = 'http://localhost:1420/';
const browser = await chromium.launch();
const page = await browser.newPage();
const errors = [];

page.on('pageerror', (error) => errors.push(`PAGEERROR: ${error.stack ?? error.message}`));
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(`CONSOLE: ${message.text()}`);
});

let loaded = false;
for (let attempt = 0; attempt < 40 && !loaded; attempt += 1) {
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 3000 });
    loaded = true;
  } catch {
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}

if (!loaded) {
  console.log('SERVER NEVER CAME UP');
} else {
  // Walk the first-run flow so the probe reaches Home like a real install.
  for (const name of [/continue/i, /skip for now/i]) {
    const button = page.getByRole('button', { name });
    if (await button.isVisible().catch(() => false)) {
      await button.click().catch(() => undefined);
      await page.waitForTimeout(1200);
    }
  }
  await page.waitForTimeout(2500);
  console.log(errors.slice(0, 10).join('\n\n') || 'NO ERRORS');
  console.log('--- BODY ---');
  console.log((await page.locator('body').innerText()).slice(0, 800));
}

await browser.close();
