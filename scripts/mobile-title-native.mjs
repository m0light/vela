import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

/**
 * Device check for the real title → native player flow (dev tool).
 *
 * The video is a TextureView below the WebView, so the visual proof comes from
 * `adb screencap`; CDP only drives the chrome and reports the DOM state.
 *
 * Usage: adb sees the device, the debug build is installed and running, then:
 *   node scripts/mobile-title-native.mjs [screenshot.png] [movie|tv] [tmdbId]
 */

const screenshot = process.argv[2] ?? 'vela-title-native.png';
const type = process.argv[3] ?? 'movie';
const id = process.argv[4] ?? '550';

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

await page.evaluate(
  ({ type, id }) => {
    window.location.hash = `#/title/${type}/${id}`;
  },
  { type, id },
);
await page.waitForTimeout(2500);

const playButtons = page.locator('button:has(svg.lucide-play)');
const labels = [];
for (let index = 0; index < Math.min(await playButtons.count(), 8); index += 1) {
  const button = playButtons.nth(index);
  labels.push({
    aria: await button.getAttribute('aria-label'),
    text: (await button.innerText()).trim().slice(0, 60),
  });
}
console.log('play buttons', labels);

let chosen = 0;
const labelAt = (index) => `${labels[index]?.aria ?? ''} ${labels[index]?.text ?? ''}`;
const isTrailer = (label) => /trailer|إعلان/i.test(label);
// The hero resumes with "Resume on <server>"; other play icons open the watch
// status menu ("Watch now"), which is not the player.
for (let index = 0; index < labels.length; index += 1) {
  const label = labelAt(index);
  if (!isTrailer(label) && /play on|resume|استئناف/i.test(label)) {
    chosen = index;
    break;
  }
}
if (chosen === 0 && !/play on|resume|استئناف/i.test(labelAt(0))) {
  const fallback = labels.findIndex((_, index) => {
    const label = labelAt(index);
    return !isTrailer(label) && /play|شاهد|تشغيل/i.test(label) && !/أشاهده الآن/i.test(label);
  });
  if (fallback >= 0) chosen = fallback;
}
await playButtons.nth(chosen).click();
console.log('clicked', labels[chosen]);

await page.waitForFunction(
  () => {
    const slider = document.querySelector('input[type="range"]');
    const text = document.body.innerText;
    return Boolean(slider) || /failed|could not|error|تعذر|فشل/i.test(text);
  },
  null,
  { timeout: 120_000 },
);
// Wait for the first native position event; a provider that never prepares
// still lets the harness report its DOM state.
await page
  .waitForFunction(
    () => document.querySelector('.vela-player')?.getAttribute('data-native-ready') === 'true',
    null,
    { timeout: 45_000 },
  )
  .catch(() => undefined);
// The first position event can arrive while the decoder is still filling.
// Capture the artifact only once the buffering pill is gone.
await page
  .waitForFunction(
    () => {
      const player = document.querySelector('.vela-player');
      return (
        player?.getAttribute('data-native-waiting') === 'false' &&
        player?.getAttribute('data-native-playing') === 'true'
      );
    },
    null,
    { timeout: 60_000 },
  )
  .catch(() => undefined);
await page.waitForTimeout(1500);

// Pointer movement reveals the auto-hiding deck without toggling playback.
const viewport = await page.evaluate(() => ({
  width: window.innerWidth,
  height: window.innerHeight,
}));

async function reveal() {
  await page.mouse.move(viewport.width / 2, viewport.height / 2);
  await page.waitForTimeout(700);
}

const state = await page.evaluate(() => {
  const shell = document.querySelector('.app-shell');
  const player = document.querySelector('.vela-player');
  const sliders = Array.from(document.querySelectorAll('input[type="range"]')).map((input) => ({
    label: input.getAttribute('aria-label'),
    value: input.value,
    max: input.max,
  }));
  return {
    surface: document.documentElement.getAttribute('data-native-surface'),
    shellVisibility: shell ? getComputedStyle(shell).visibility : null,
    bodyBackground: getComputedStyle(document.body).backgroundColor,
    native: player
      ? {
          ready: player.getAttribute('data-native-ready'),
          waiting: player.getAttribute('data-native-waiting'),
          playing: player.getAttribute('data-native-playing'),
        }
      : null,
    playerText: (player?.innerText ?? '').slice(0, 700),
    sliders,
  };
});
console.log('state', state);
adbScreenshot(screenshot);
console.log(`device screenshot: ${screenshot}`);

await reveal();
adbScreenshot(screenshot.replace(/\.png$/, '-chrome.png'));

const pause = page.locator('button:has(svg.lucide-pause)').last();
await reveal();
const pauseReady = await pause
  .evaluate((element) => !element.closest('[inert]'))
  .catch(() => false);
if (pauseReady && (await pause.isVisible().catch(() => false))) {
  await pause
    .click({ timeout: 5000 })
    .catch((error) => console.log('pause click failed', error.message));
  await page.waitForTimeout(1200);
  const paused = await page.evaluate(() => {
    const player = document.querySelector('.vela-player');
    return {
      text: (player?.innerText ?? '').slice(0, 700),
      ready: player?.getAttribute('data-native-ready'),
      waiting: player?.getAttribute('data-native-waiting'),
      playing: player?.getAttribute('data-native-playing'),
      slider: document.querySelector('input[type="range"]')?.value ?? null,
    };
  });
  console.log('paused', paused);
} else {
  console.log('pause control not exposed');
}

await reveal();
const forward = page.locator('button:has(svg.lucide-rotate-cw)').first();
const forwardReady = await forward
  .evaluate((element) => !element.closest('[inert]'))
  .catch(() => false);
if (forwardReady && (await forward.isVisible().catch(() => false))) {
  await forward
    .click({ timeout: 5000 })
    .catch((error) => console.log('forward click failed', error.message));
  await page.waitForTimeout(2500);
  const seeked = await page.evaluate(() => {
    const player = document.querySelector('.vela-player');
    return {
      text: (player?.innerText ?? '').slice(0, 700),
      ready: player?.getAttribute('data-native-ready'),
      waiting: player?.getAttribute('data-native-waiting'),
      playing: player?.getAttribute('data-native-playing'),
      slider: document.querySelector('input[type="range"]')?.value ?? null,
    };
  });
  console.log('after +10s', seeked);
  adbScreenshot(screenshot.replace(/\.png$/, '-seek.png'));
} else {
  console.log('forward control not exposed');
}

// The three player controls: immediate hide (and tap to restore), display
// mode cycling, and activity rotation.
await reveal();
const hide = page.getByTestId('player-hide-controls');
if (await hide.count()) {
  await hide.click({ force: true });
  await page.waitForTimeout(500);
  const hidden = await page.evaluate(
    () => document.querySelector('.vela-player')?.getAttribute('data-native-controls') ?? null,
  );
  console.log('hide controls', hidden);
  adbScreenshot(screenshot.replace(/\.png$/, '-hidden.png'));

  const view = await page.evaluate(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
  }));
  await page.mouse.click(view.width / 2, view.height / 3);
  await page.waitForTimeout(700);
  const shown = await page.evaluate(
    () => document.querySelector('.vela-player')?.getAttribute('data-native-controls') ?? null,
  );
  console.log('reveal controls', shown);
} else {
  console.log('hide control not exposed');
}

await reveal();
const displayMode = page.getByTestId('player-display-mode');
if (await displayMode.count()) {
  await displayMode.click({ force: true });
  await page.waitForTimeout(1200);
  console.log('display mode', await displayMode.getAttribute('aria-label'));
  adbScreenshot(screenshot.replace(/\.png$/, '-display.png'));

  // Return to Fit from wherever the cycle landed, leaving the default in place.
  for (let step = 0; step < 3; step += 1) {
    const label = (await displayMode.getAttribute('aria-label')) ?? '';
    if (label.endsWith('Fit')) break;
    await displayMode.click({ force: true });
    await page.waitForTimeout(500);
  }
  console.log('display mode restored', await displayMode.getAttribute('aria-label'));
} else {
  console.log('display mode control not exposed');
}

await reveal();
const rotate = page.getByTestId('player-rotate');
if (await rotate.count()) {
  const before = await page.evaluate(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
    orientation: window.screen.orientation?.type ?? null,
  }));
  await rotate.click({ force: true });
  await page.waitForTimeout(2500);
  const after = await page.evaluate(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
    orientation: window.screen.orientation?.type ?? null,
  }));
  console.log('rotate', { before, after });
  adbScreenshot(screenshot.replace(/\.png$/, '-landscape.png'));
} else {
  console.log('rotate control not exposed');
}

await page.keyboard.press('Escape');
await page.waitForTimeout(2000);
const closed = await page.evaluate(() => ({
  surface: document.documentElement.getAttribute('data-native-surface'),
  dialog: Boolean(document.querySelector('[role="dialog"]')),
  shellVisibility: document.querySelector('.app-shell')
    ? getComputedStyle(document.querySelector('.app-shell')).visibility
    : null,
  viewport: { width: window.innerWidth, height: window.innerHeight },
  orientation: window.screen.orientation?.type ?? null,
}));
console.log('closed', closed);
adbScreenshot(screenshot.replace(/\.png$/, '-closed.png'));

if (errors.length > 0) {
  console.log('\nConsole errors:');
  for (const error of errors) console.log(error);
}

await browser.close();
