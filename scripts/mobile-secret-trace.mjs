import { chromium } from '@playwright/test';

/** Logs Capacitor bridge calls for the secret store (developer tool). */

const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
const page = browser.contexts().flatMap((context) => context.pages())[0];
if (!page) {
  console.error('No WebView page found on the CDP endpoint.');
  process.exit(1);
}
page.setDefaultTimeout(120_000);

page.on('console', (message) => console.log(`[${message.type()}] ${message.text()}`));
page.on('pageerror', (error) => console.log(`[pageerror] ${error.message}`));

await page.addInitScript(() => {
  const wrap = () => {
    const capacitor = window.Capacitor;
    if (!capacitor?.nativePromise) return false;
    const original = capacitor.nativePromise.bind(capacitor);
    capacitor.nativePromise = async (plugin, method, options) => {
      try {
        const result = await original(plugin, method, options);
        if (plugin === 'VelaNative' && method.startsWith('secrets')) {
          const value = result?.value;
          console.log(
            `NATIVE ${method} ${JSON.stringify(options)} => ${
              value ? `value:${value.length}` : JSON.stringify(result)
            }`,
          );
        }
        return result;
      } catch (error) {
        console.log(`NATIVE ERROR ${method} ${String(error)}`);
        throw error;
      }
    };
    return true;
  };
  if (!wrap()) {
    const timer = setInterval(() => {
      if (wrap()) clearInterval(timer);
    }, 10);
  }
});

await page.reload({ waitUntil: 'load' });
await page.waitForTimeout(8000);
console.log('\n--- home text ---');
console.log((await page.locator('body').innerText()).slice(0, 900));
await browser.close();
