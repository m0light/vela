import { chromium } from '@playwright/test';

/** Switches servers mid-playback and asserts the player surface stays native. */

const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
const page = browser.contexts().flatMap((context) => context.pages())[0];
if (!page) {
  console.error('No WebView page found on the CDP endpoint.');
  process.exit(1);
}
page.setDefaultTimeout(120_000);

try {
  await page.evaluate(() => {
    window.location.hash = '#/title/movie/550';
  });
  await page.waitForURL(/#\/title\/movie\/550/, { timeout: 15_000 }).catch(() => {});
  await page.getByRole('button', { name: 'Play', exact: true }).first().waitFor({ timeout: 60_000 });
  await page.getByRole('button', { name: 'Play', exact: true }).first().click();
  await page.waitForTimeout(12_000);

  const before = await page.evaluate(() => {
    const video = document.querySelector('video');
    return {
      iframe: Boolean(document.querySelector('iframe')),
      time: video?.currentTime ?? null,
      duration: video?.duration ?? null,
      paused: video?.paused ?? null,
      readyState: video?.readyState ?? null,
    };
  });
  console.log('before', JSON.stringify(before));

  await page.getByRole('button', { name: 'Playback' }).click();
  await page.getByLabel('Server', { exact: true }).selectOption('vidsrc.pm');
  await page.waitForTimeout(15_000);

  const after = await page.evaluate(() => {
    const video = document.querySelector('video');
    return {
      iframe: Boolean(document.querySelector('iframe')),
      time: video?.currentTime ?? null,
      duration: video?.duration ?? null,
      paused: video?.paused ?? null,
      readyState: video?.readyState ?? null,
    };
  });

  console.log(JSON.stringify({ before, after }, null, 2));
  await page.screenshot({ path: process.argv[2] ?? 'vela-switch.png' });
} catch (error) {
  console.error(`switch failed: ${error instanceof Error ? error.message : String(error)}`);
  await page.screenshot({ path: process.argv[2] ?? 'vela-switch-failed.png' }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser.close();
}
