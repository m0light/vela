import { protocol } from 'electron';
import { readFile } from 'node:fs/promises';
import { join, normalize, resolve, sep } from 'node:path';
import { CSP_FRAME_SOURCES } from '../src/lib/security/provider-policy';
import { log } from './log';

/**
 * Production loads the renderer over `app://vela/` rather than `file://`.
 * A standard, secure scheme gives module scripts, fetch and `'self'` CSP the
 * behaviour they have on the web, without loosening the policy.
 */

const SCHEME = 'app';
const HOST = 'vela';

/**
 * The shell may only run its own scripts and may only frame the licensed embed
 * players. Each player frame still enforces its own, separate CSP.
 */
const CSP = [
  "default-src 'self'",
  // VsEmbed ships a small WebAssembly decryptor for its stream URLs. Chrome
  // refuses `WebAssembly.compile` under a bare `script-src 'self'`; this
  // directive allows WASM only, not arbitrary eval.
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https: http:",
  "media-src 'self' data: blob: https: http:",
  "connect-src 'self' https: http:",
  "worker-src 'self' blob:",
  "font-src 'self' data:",
  `frame-src ${CSP_FRAME_SOURCES}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

const MIME: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
  '.map': 'application/json; charset=utf-8',
};

function mimeFor(path: string): string {
  const dot = path.lastIndexOf('.');
  if (dot < 0) return 'application/octet-stream';
  return MIME[path.slice(dot).toLowerCase()] ?? 'application/octet-stream';
}

function serve(body: Uint8Array, path: string, withCsp: boolean): Response {
  const headers: Record<string, string> = { 'content-type': mimeFor(path) };
  if (withCsp) headers['content-security-policy'] = CSP;
  return new Response(body, { headers });
}

/** Must run before `app.whenReady()`. */
export function registerAppScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: SCHEME,
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        corsEnabled: true,
        stream: true,
      },
    },
  ]);
}

/** Must run after `app.whenReady()`. */
export function installAppProtocol(distDir: string): void {
  const root = resolve(distDir);

  protocol.handle(SCHEME, async (request) => {
    const url = new URL(request.url);
    if (url.hostname !== HOST) return new Response('Not found', { status: 404 });

    const relative = decodeURIComponent(url.pathname).replace(/^\/+/, '');
    const target = normalize(join(root, relative));

    // Path traversal guard: the resolved file must stay under dist/.
    if (target !== root && !target.startsWith(root + sep)) {
      return new Response('Forbidden', { status: 403 });
    }

    const file = await readFile(target).catch(() => null);
    if (file) {
      const bytes = new Uint8Array(file);
      return serve(bytes, target, mimeFor(target).startsWith('text/html'));
    }

    // SPA fallback: unknown extension-less routes render the shell.
    if (!relative.includes('.')) {
      const shell = await readFile(join(root, 'index.html')).catch(() => null);
      if (shell) return serve(new Uint8Array(shell), 'index.html', true);
    }

    log.debug('missing app asset', relative);
    return new Response('Not found', { status: 404 });
  });
}
