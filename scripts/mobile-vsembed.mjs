import { chromium } from '@playwright/test';

/** Walks the VsEmbed chain inside the Android WebView (developer tool). */

const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
const page = browser.contexts().flatMap((context) => context.pages())[0];
if (!page) {
  console.error('No WebView page found on the CDP endpoint.');
  process.exit(1);
}

const result = await page.evaluate(async () => {
  const log = [];
  const vsembed = {
    Referer: 'https://vsembed.ru/',
    Origin: 'https://vsembed.ru',
  };
  const stellar = {
    Referer: 'https://stellarconductornexus.com/',
    Origin: 'https://stellarconductornexus.com',
  };
  const read = async (url, headers, kind) => {
    const response = await fetch(url, { headers, cache: 'no-store' });
    const body = kind === 'json' ? await response.json() : await response.text();
    log.push({ step: url.slice(0, 100), status: response.status, kind });
    return { status: response.status, body };
  };

  try {
    const source = await read('https://vsembed.ru/vs_src.php?type=movie&id=550', vsembed, 'json');
    const landingUrl = source.body.src;
    log.push({ landingUrl });

    const landing = await read(landingUrl, vsembed, 'text');
    const cfgMatch = landing.body.match(/window\.CFG\s*=\s*(\{[\s\S]*?\});/);
    log.push({ cfg: cfgMatch?.[1]?.slice(0, 200) ?? null });
    if (!cfgMatch) return { log, error: 'no CFG' };
    const cfg = JSON.parse(cfgMatch[1]);
    const playerUrl = new URL(cfg.playerUrl, 'https://stellarconductornexus.com').href;

    const player = await read(playerUrl, stellar, 'text');
    const configMatch = player.body.match(/window\.CONFIG\s*=\s*(\{[\s\S]*?\});/);
    if (!configMatch) return { log, error: 'no CONFIG' };
    const config = JSON.parse(configMatch[1]);
    log.push({ api: config.api, apiToken: config.apiToken?.slice(0, 30) });

    const apiUrl = `${config.api}&api_token=${encodeURIComponent(config.apiToken)}`;
    const api = await read(apiUrl, stellar, 'json');
    log.push({ apiKeys: Object.keys(api.body), error: api.body.error ?? null });
    if (!api.body?.vs?.wasm_url) return { log, error: 'no wasm_url', body: api.body };

    const wasm = await fetch(api.body.vs.wasm_url, { headers: stellar, cache: 'no-store' });
    const wasmBytes = new Uint8Array(await wasm.arrayBuffer());
    log.push({ wasmStatus: wasm.status, wasmBytes: wasmBytes.length });

    const module = await WebAssembly.compile(wasmBytes);
    const instance = await WebAssembly.instantiate(module, {});
    const exports = instance.exports;
    const binary = atob(api.body.data.stream_urls.replace(/\s+/g, ''));
    const encoded = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      encoded[index] = binary.charCodeAt(index);
    }
    const pointer = exports.alloc(encoded.length);
    new Uint8Array(exports.memory.buffer, pointer, encoded.length).set(encoded);
    const length = exports.decrypt(pointer, encoded.length);
    const plain = new TextDecoder().decode(
      new Uint8Array(exports.memory.buffer, pointer + 12, length),
    );
    log.push({ decrypted: plain.slice(0, 300), length });

    const stream = plain.split(/\r?\n/)[0];
    const origin = new URL(stream).origin;
    const tokenResponse = await fetch(
      `${origin}/generate.php?api_token=${encodeURIComponent(config.apiToken)}`,
      { headers: stellar, cache: 'no-store' },
    );
    const token = (await tokenResponse.text()).trim();
    log.push({ tokenStatus: tokenResponse.status, token: token.slice(0, 20) });

    const id = /\/pl\/([A-Za-z0-9_-]{40,160})/.exec(stream)?.[1];
    const playlistUrl = `${origin}/pli/${id}/master.m3u8?token=${encodeURIComponent(token)}`;
    const playlist = await fetch(playlistUrl, { headers: stellar, cache: 'no-store' });
    const playlistBody = await playlist.text();
    log.push({ playlistStatus: playlist.status, playlist: playlistBody.slice(0, 200) });

    return { log };
  } catch (error) {
    return { log, error: error instanceof Error ? `${error.name}: ${error.message}` : String(error) };
  }
});

console.log(JSON.stringify(result, null, 2));
await browser.close();
