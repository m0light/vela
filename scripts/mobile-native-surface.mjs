import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

/**
 * Device check for the native media surface (dev tool).
 *
 * The native TextureView renders below the WebView, so a Playwright/CDP
 * screenshot cannot see the video. This script drives the harness over CDP
 * and takes the visual proof with `adb screencap`.
 *
 * Usage: adb must see the device, the debug build must be installed and
 * running, then: node scripts/mobile-native-surface.mjs [screenshot.png] [hls|dash]
 */

const screenshot = process.argv[2] ?? 'vela-native-surface.png';
const requestedFormat = process.argv[3] === 'dash' ? 'dash' : 'hls';

function adb(args) {
  return execFileSync('adb', args, { encoding: 'utf8' }).trim();
}

function adbScreenshot(path) {
  const bytes = execFileSync('adb', ['exec-out', 'screencap', '-p'], {
    maxBuffer: 64 * 1024 * 1024,
  });
  writeFileSync(path, bytes);
}

const pid = adb(['shell', 'pidof', 'app.vela.mobile']).split(/\s+/)[0];
if (!pid) {
  console.error('Vela is not running. Launch app.vela.mobile first.');
  process.exit(1);
}

try {
  adb(['forward', '--remove', 'tcp:9222']);
} catch {
  // No previous forward.
}
adb(['forward', 'tcp:9222', `localabstract:webview_devtools_remote_${pid}`]);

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
  window.location.hash = '#/dev/native-surface';
});
await page.waitForTimeout(1500);

// A previous run may have died while the surface was open.
const staleClose = page.getByTestId('native-surface-close');
if (await staleClose.isVisible().catch(() => false)) {
  await staleClose.click();
  await page.waitForTimeout(800);
}

const shell = await page.evaluate(() => ({
  player: Boolean(window.__VELA_NATIVE__),
  heading: document.querySelector('h1')?.textContent ?? null,
  body: document.body.innerText.slice(0, 300),
}));
console.log('harness', shell);

if (requestedFormat === 'dash') {
  await page.getByRole('button', { name: 'DASH sample' }).click();
}

await page.getByTestId('native-surface-open').click();
await page.waitForFunction(
  () =>
    document
      .querySelector('[data-testid="native-surface-status"]')
      ?.textContent?.startsWith('open'),
  null,
  { timeout: 120_000 },
);
await page.waitForTimeout(6000);

const state = await page.evaluate(() => {
  const text = (id) => document.querySelector(`[data-testid="${id}"]`)?.textContent ?? null;
  return {
    status: text('native-surface-status'),
    position: text('native-surface-position'),
    htmlSurface: document.documentElement.getAttribute('data-native-surface'),
    bodyBackground: getComputedStyle(document.body).backgroundColor,
    htmlBackground: getComputedStyle(document.documentElement).backgroundColor,
    controls: document.body.innerText.slice(-400),
  };
});
console.log('playing', state);
adbScreenshot(screenshot);
console.log(`device screenshot: ${screenshot}`);

await page.getByRole('button', { name: 'Pause' }).click();
await page.waitForTimeout(1500);
const paused = await page.evaluate(
  () => document.querySelector('[data-testid="native-surface-position"]')?.textContent ?? null,
);
console.log('paused at', paused);

await page.getByRole('button', { name: 'Play' }).click();
await page.getByRole('button', { name: '+10s' }).click();
await page.waitForTimeout(2500);
const seeked = await page.evaluate(
  () => document.querySelector('[data-testid="native-surface-position"]')?.textContent ?? null,
);
console.log('after +10s', seeked);
adbScreenshot(screenshot.replace(/\.png$/, '-seek.png'));

await page.getByTestId('native-surface-close').click();
await page.waitForTimeout(1500);
const closed = await page.evaluate(() => ({
  htmlSurface: document.documentElement.getAttribute('data-native-surface'),
  bodyBackground: getComputedStyle(document.body).backgroundColor,
  body: document.body.innerText.slice(0, 120),
}));
console.log('closed', closed);
adbScreenshot(screenshot.replace(/\.png$/, '-closed.png'));

if (errors.length > 0) {
  console.log('\nConsole errors:');
  for (const error of errors) console.log(error);
}

await browser.close();
