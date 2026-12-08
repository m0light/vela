import { chromium } from '@playwright/test';

/**
 * Tiny CDP probe for the Android WebView. The debug build enables WebView
 * debugging; forward the socket first:
 *
 *   adb forward tcp:9222 localabstract:webview_devtools_remote_<pid>
 *   node scripts/mobile-cdp.mjs "#/dev/providers" vela-providers.png
 *
 * This is a developer tool, not part of the app.
 */

const route = process.argv[2] ?? null;
const screenshot = process.argv[3] ?? null;

const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
const contexts = browser.contexts();
const pages = contexts.flatMap((context) => context.pages());
const page = pages[0];
if (!page) {
  console.error('No WebView page found on the CDP endpoint.');
  process.exit(1);
}

if (route) {
  await page.evaluate((hash) => {
    window.location.hash = hash;
  }, route.startsWith('#') ? route : `#${route}`);
  await page.waitForTimeout(1500);
}

console.log(`url: ${page.url()}`);
console.log(`title: ${await page.title()}`);
console.log(await page.locator('body').innerText());

if (screenshot) {
  await page.screenshot({ path: screenshot, fullPage: false });
  console.log(`screenshot: ${screenshot}`);
}

await browser.close();
