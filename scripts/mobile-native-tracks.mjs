import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

/**
 * Device check for native track selection (dev tool).
 *
 * Opens Apple's advanced HLS sample in `#/dev/native-surface`, then drives the
 * quality, audio and subtitle controls that read `levels`/`tracks` events. The
 * sample is used because it exposes six video rungs, three audio renditions
 * and both WebVTT and CEA-608 subtitle tracks.
 *
 * Usage: adb must see the device, the debug build must be installed and
 * running, then: node scripts/mobile-native-tracks.mjs [screenshot.png]
 */

const screenshot = process.argv[2] ?? 'vela-native-tracks.png';
const HARNESS =
  'https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8';

function adb(args) {
  return execFileSync('adb', args, { encoding: 'utf8' }).trim();
}

function adbScreenshot(path) {
  writeFileSync(
    path,
    execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 64 * 1024 * 1024 }),
  );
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

const status = () =>
  page.evaluate(
    () => document.querySelector('[data-testid="native-surface-status"]')?.textContent ?? null,
  );
const cue = () =>
  page.evaluate(
    () => document.querySelector('[data-testid="native-surface-cue"]')?.textContent ?? null,
  );
const pressed = () =>
  page.evaluate(() =>
    [...document.querySelectorAll('button[aria-pressed="true"]')].map(
      (button) => button.textContent?.trim() ?? '',
    ),
  );

await page.evaluate(() => {
  window.location.hash = '#/dev/native-surface';
});
await page.waitForTimeout(1500);

const staleClose = page.getByTestId('native-surface-close');
if (await staleClose.isVisible().catch(() => false)) {
  await staleClose.click();
  await page.waitForTimeout(800);
}

await page.locator('input').first().fill(HARNESS);
await page.evaluate(() => {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
});
await page.waitForTimeout(500);
await page.getByTestId('native-surface-open').click({ force: true });
await page.waitForFunction(
  () =>
    document
      .querySelector('[data-testid="native-surface-status"]')
      ?.textContent?.startsWith('open'),
  null,
  { timeout: 120_000 },
);
await page.getByRole('button', { name: '720p', exact: true }).waitFor();
await page.getByRole('button', { name: 'English (CC)', exact: true }).waitFor();
console.log('tracks', { status: await status(), pressed: await pressed() });

await page.getByRole('button', { name: '720p', exact: true }).click();
await page.waitForFunction(
  () =>
    document.querySelector('[data-testid="native-surface-status"]')?.textContent?.includes('720p'),
  null,
  { timeout: 30_000 },
);
console.log('quality', { status: await status(), pressed: await pressed() });

const audio = page.getByRole('button', { name: /5\.1 AC-3/ }).first();
await audio.click();
await page.waitForTimeout(2500);
if (!(await pressed()).includes('English · 5.1 AC-3')) {
  throw new Error('The 5.1 audio track did not become selected');
}
console.log('audio', { pressed: await pressed() });

const subtitles = page.getByRole('button', { name: 'English', exact: true });
await subtitles.click();
await page.waitForFunction(
  () => Boolean(document.querySelector('[data-testid="native-surface-cue"]')?.textContent),
  null,
  { timeout: 30_000 },
);
console.log('subtitles', { cue: await cue(), pressed: await pressed() });
adbScreenshot(screenshot);

await page.getByRole('button', { name: '+10s', exact: true }).click();
await page.waitForTimeout(4000);
const afterSeek = await cue();
console.log('after seek', {
  position: await page.getByTestId('native-surface-position').innerText(),
  cue: afterSeek,
});

await page.getByRole('button', { name: 'Off', exact: true }).click();
await page.waitForTimeout(3000);
if (await cue()) throw new Error('Cues still render after turning subtitles off');
if ((await pressed()).some((label) => label === 'English' || label === 'English (CC)')) {
  throw new Error('A subtitle track is still selected after Off');
}
console.log('off', { pressed: await pressed() });

await page.getByTestId('native-surface-quality-auto').click();
await page.waitForTimeout(2500);
if ((await pressed()).includes('720p')) throw new Error('Auto did not clear the pinned height');
console.log('auto', { status: await status(), pressed: await pressed() });

const cover = page.getByRole('button', { name: 'Cover', exact: true });
await cover.click({ force: true });
await page.waitForTimeout(1000);
if ((await cover.getAttribute('aria-pressed')) !== 'true') {
  throw new Error('Cover display mode did not become active');
}
await page.getByRole('button', { name: 'Fit', exact: true }).click({ force: true });
await page.waitForTimeout(1000);
console.log('display modes', { cover: 'ok', fit: 'restored' });

const landscape = page.getByTestId('native-surface-landscape');
if (await landscape.count()) {
  await landscape.click({ force: true });
  await page.waitForTimeout(2000);
  const landscapeView = await page.evaluate(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
    orientation: window.screen.orientation?.type ?? null,
  }));
  if (landscapeView.width <= landscapeView.height) {
    throw new Error(`Rotation did not reach landscape: ${JSON.stringify(landscapeView)}`);
  }
  console.log('landscape', landscapeView);

  await page.getByTestId('native-surface-portrait').click({ force: true });
  await page.waitForTimeout(2000);
  const portraitView = await page.evaluate(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
    orientation: window.screen.orientation?.type ?? null,
  }));
  if (portraitView.height <= portraitView.width) {
    throw new Error(`Rotation did not return to portrait: ${JSON.stringify(portraitView)}`);
  }
  console.log('portrait', portraitView);
}

await page.getByTestId('native-surface-close').click();
await page.waitForTimeout(2500);
const closed = await page.evaluate(() => ({
  surface: document.documentElement.getAttribute('data-native-surface'),
  viewport: { width: window.innerWidth, height: window.innerHeight },
}));
if (closed.surface) throw new Error('The native surface marker survived close');
if (closed.viewport.width > closed.viewport.height) {
  throw new Error(`Auto orientation did not restore portrait: ${JSON.stringify(closed.viewport)}`);
}

if (errors.length > 0) {
  console.log('\nConsole errors:');
  for (const error of errors) console.log(error);
}
console.log('native track selection passed');
await browser.close();
