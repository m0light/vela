import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Builds the renderer with the mobile CSP, copies it into the native project,
 * and optionally assembles a debug APK. No credentials are required; the same
 * Vite build is what Electron ships.
 *
 * Usage: node scripts/build-mobile.mjs [sync|android|ios]
 */

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const target = process.argv[2] ?? 'sync';
const isWindows = process.platform === 'win32';

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: options.cwd ?? root,
    stdio: 'inherit',
    env: { ...process.env, ...options.env },
    shell: isWindows,
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

if (target !== 'sync' && target !== 'android' && target !== 'ios') {
  console.error(`Unknown target "${target}". Use sync, android or ios.`);
  process.exit(1);
}

run('pnpm', ['exec', 'vite', 'build'], {
  env: { VELA_MOBILE: '1', VITE_DEV_ROUTES: process.env.VITE_DEV_ROUTES ?? '1' },
});
run('pnpm', ['exec', 'cap', 'sync', target === 'ios' ? 'ios' : 'android']);

if (target === 'android') {
  run(isWindows ? 'gradlew.bat' : './gradlew', ['assembleDebug'], {
    cwd: join(root, 'android'),
  });
}
