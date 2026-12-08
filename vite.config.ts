import { fileURLToPath, URL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/**
 * The packaged WebView gets a meta CSP. Electron installs its policy as a
 * response header in `electron/protocols.ts`; the mobile build has no response
 * headers of its own, so the same shape is injected at build time.
 *
 * Mobile never frames a provider (every provider resolves natively), so
 * `frame-src 'none'` is stricter than the desktop policy on purpose.
 */
const MOBILE_CSP = [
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
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

function mobileCsp(): Plugin {
  return {
    name: 'vela-mobile-csp',
    transformIndexHtml(html) {
      if (!process.env.VELA_MOBILE) return html;
      return html.replace(
        '<head>',
        `<head>\n    <meta http-equiv="Content-Security-Policy" content="${MOBILE_CSP}" />`,
      );
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), mobileCsp()],
  clearScreen: false,
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: 1420,
    strictPort: true,
    watch: { ignored: ['**/dist-electron/**', '**/release/**'] },
  },
  // VELA_ vars are build-time credentials (see .env.example). They are inlined
  // into the bundle on purpose so the app works without a runtime key prompt.
  envPrefix: ['VITE_', 'VELA_'],
  build: {
    target: ['es2021', 'chrome105', 'safari15'],
    sourcemap: false,
  },
});
