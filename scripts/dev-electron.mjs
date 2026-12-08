import { spawn } from 'node:child_process';
import { createConnection } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Dev loop: Vite serves the renderer on :1420, then Electron loads that URL.
 * No extra dependency — the port is polled with node:net.
 *
 * Vite may bind IPv6-only (`[::1]`) depending on the machine, so both loopback
 * families are polled before giving up.
 */

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 1420;
const HOSTS = ['127.0.0.1', '::1'];

function probe(host, port, timeoutMs) {
  return new Promise((done) => {
    const socket = createConnection({ port, host });
    const finish = (ok) => {
      socket.removeAllListeners();
      socket.destroy();
      done(ok);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('error', () => finish(false));
    socket.once('timeout', () => finish(false));
  });
}

async function waitForServer(timeoutMs = 60_000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    for (const host of HOSTS) {
      if (await probe(host, PORT, 1000)) return host;
    }
    await new Promise((done) => setTimeout(done, 250));
  }
  throw new Error(`nothing accepted a connection on port ${PORT}`);
}

function run(command, args, options = {}) {
  return spawn(command, args, { cwd: root, stdio: 'inherit', ...options });
}

/** On Windows a shell-spawned grandchild survives a plain kill. */
function killTree(child) {
  if (!child || child.killed || child.exitCode !== null) return;
  if (process.platform === 'win32' && child.pid) {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    return;
  }
  child.kill();
}

/** Run Vite's own JS entry so no shell wrapper is needed on Windows. */
const viteEntry = join(root, 'node_modules', 'vite', 'bin', 'vite.js');
const vite = run(process.execPath, [viteEntry]);
let electronProcess = null;

const shutdown = (code = 0) => {
  killTree(vite);
  killTree(electronProcess);
  process.exit(code);
};

try {
  const host = await waitForServer();
  console.log(`[dev] renderer ready on ${host}:${PORT}`);

  const bundle = run(process.execPath, [join(root, 'scripts/build-electron.mjs')]);
  const bundleCode = await new Promise((done) => bundle.on('exit', done));
  if (bundleCode !== 0) throw new Error('electron bundle failed');

  const { default: electronPath } = await import('electron');
  electronProcess = run(electronPath, ['.'], {
    env: { ...process.env, VELA_DEV_SERVER_URL: `http://localhost:${PORT}` },
  });
  electronProcess.on('exit', (code) => shutdown(code ?? 0));
} catch (error) {
  console.error(`[dev] ${error instanceof Error ? error.message : String(error)}`);
  shutdown(1);
}

process.on('SIGINT', () => shutdown(0));
