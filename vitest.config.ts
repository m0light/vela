import { fileURLToPath, URL } from 'node:url';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/**
 * Electron's esbuild bundle loads SQL with a text loader. Vitest needs the
 * same behaviour so the repository contract suite can import the migration
 * registry instead of scanning the directory.
 */
const sqlText: Plugin = {
  name: 'sql-text',
  enforce: 'pre',
  transform(code, id) {
    if (!id.endsWith('.sql')) return null;
    return { code: `export default ${JSON.stringify(code)};`, map: null };
  },
};

export default defineConfig({
  plugins: [react(), sqlText],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    exclude: ['e2e/**', 'node_modules/**'],
    restoreMocks: true,
    clearMocks: true,
    unstubGlobals: true,
    css: false,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      include: ['src/lib/**'],
      thresholds: {
        'src/lib/**': {
          statements: 70,
        },
      },
    },
  },
});
