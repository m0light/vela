import { chromium } from '@playwright/test';

/** Runs a fetch inside the Android WebView (developer tool). */

const [url, ...headerArgs] = process.argv.slice(2);
if (!url) {
  console.error('usage: node scripts/mobile-fetch.mjs <url> [Header=value ...]');
  process.exit(1);
}

const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
const page = browser.contexts().flatMap((context) => context.pages())[0];
if (!page) {
  console.error('No WebView page found on the CDP endpoint.');
  process.exit(1);
}

const headers = Object.fromEntries(
  headerArgs.map((argument) => {
    const index = argument.indexOf('=');
    return index < 0 ? [argument, ''] : [argument.slice(0, index), argument.slice(index + 1)];
  }),
);
const result = await page.evaluate(
  async ({ url, headers }) => {
    try {
      const response = await fetch(url, { headers, cache: 'no-store' });
      const text = await response.text();
      return { status: response.status, text: text.slice(0, 4000) };
    } catch (error) {
      return { status: 0, text: error instanceof Error ? error.message : String(error) };
    }
  },
  { url, headers },
);
console.log(JSON.stringify(result, null, 2));
await browser.close();
