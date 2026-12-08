import { chromium } from '@playwright/test';

/** Inspects why the home catalog is in limited mode (developer tool). */

const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
const page = browser.contexts().flatMap((context) => context.pages())[0];
if (!page) {
  console.error('No WebView page found on the CDP endpoint.');
  process.exit(1);
}
page.setDefaultTimeout(120_000);

const errors = [];
page.on('console', (message) => {
  if (message.type() === 'error' || message.type() === 'warning') {
    errors.push(`[${message.type()}] ${message.text()}`);
  }
});
page.on('pageerror', (error) => errors.push(`[pageerror] ${error.message}`));
page.on('requestfailed', (request) => {
  errors.push(`[requestfailed] ${request.url()} ${request.failure()?.errorText ?? ''}`);
});

const result = await page.evaluate(async () => {
  const out = {};
  try {
    const plugin = window.Capacitor?.Plugins?.VelaNative;
    out.hasPlugin = Boolean(plugin);
    out.pluginMethods = plugin ? Object.keys(plugin).sort() : [];
    if (plugin) {
      try {
        const secret = await plugin.secretsGet({ key: 'TmdbApiKey' });
        out.secret = secret?.value ? `present:${secret.value.length}` : 'missing';
      } catch (error) {
        out.secretError = String(error);
      }
    }
  } catch (error) {
    out.pluginError = String(error);
  }
  return out;
});
console.log(JSON.stringify(result, null, 2));
console.log('\n--- errors ---');
for (const error of errors.slice(-40)) console.log(error);
await browser.close();
