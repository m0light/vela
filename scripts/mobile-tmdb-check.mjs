import { chromium } from '@playwright/test';

/** Checks the saved TMDB credential against the live API (developer tool). */

const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
const page = browser.contexts().flatMap((context) => context.pages())[0];
if (!page) {
  console.error('No WebView page found on the CDP endpoint.');
  process.exit(1);
}
page.setDefaultTimeout(120_000);

const result = await page.evaluate(async () => {
  const plugin = window.Capacitor?.Plugins?.VelaNative;
  if (!plugin) return { error: 'no plugin' };
  const secret = await plugin.secretsGet({ key: 'TmdbApiKey' });
  const key = secret?.value;
  if (!key) return { error: 'no key' };
  const out = { keyLength: key.length, keyIsJwt: key.startsWith('eyJ') };
  try {
    const response = await fetch(`https://api.themoviedb.org/3/movie/550?api_key=${key}`);
    out.status = response.status;
    const body = await response.json();
    out.ok = Boolean(body?.title);
    out.title = body?.title ?? null;
    out.message = body?.status_message ?? null;
  } catch (error) {
    out.fetchError = String(error);
  }
  return out;
});
console.log(JSON.stringify(result, null, 2));
await browser.close();
