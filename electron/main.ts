import { app, BrowserWindow, session } from 'electron';
import { join } from 'node:path';
import { loadAdblockExtension } from './adblock';
import { closeDatabase, openDatabase } from './db';
import { registerIpcHandlers } from './ipc';
import { log } from './log';
import { cancelDownloads, hardenWebContents } from './navigation';
import { installAppProtocol, registerAppScheme } from './protocols';
import { installNativeStreamReferer } from './streams';
import { getMainWindow, setMainWindow } from './window';
import { readWindowState, trackWindowState } from './window-state';

/**
 * Chromium removed Manifest V2 extensions; uBlock Origin is MV2. These flags
 * re-enable the manifest version so `session.loadExtension` can load it.
 */
app.commandLine.appendSwitch(
  'disable-features',
  'ExtensionManifestV2Unsupported,ExtensionManifestV2Disabled,ExtensionManifestV2DeprecationWarning',
);

app.setAppUserModelId('app.vela.desktop');
// Keep the existing userData directory ("Vela") across the CeeMax display
// rename; changing it would orphan vela.db and secrets.json.
app.setName('Vela');

// The privileged scheme must be registered before the app is ready.
registerAppScheme();

const DEV_URL = process.env.VELA_DEV_SERVER_URL ?? 'http://localhost:1420';

function createWindow(): BrowserWindow {
  const state = readWindowState();

  const window = new BrowserWindow({
    width: state.width,
    height: state.height,
    minWidth: 1024,
    minHeight: 640,
    title: 'CeeMax',
    show: false,
    backgroundColor: '#0d0e10',
    icon: join(app.getAppPath(), 'build', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: false,
    },
  });

  hardenWebContents(window.webContents);
  trackWindowState(window);
  setMainWindow(window);

  window.once('ready-to-show', () => {
    window.show();
    if (state.maximized) window.maximize();
  });

  window.webContents.on('did-fail-load', (_event, code, description, url) => {
    log.error('renderer failed to load', code, description, url);
  });

  window.on('closed', () => setMainWindow(null));

  if (app.isPackaged) {
    void window.loadURL('app://vela/index.html');
  } else {
    void window.loadURL(DEV_URL);
  }

  return window;
}

async function bootstrap(): Promise<void> {
  if (!app.requestSingleInstanceLock()) {
    app.quit();
    return;
  }

  app.on('second-instance', () => {
    const window = getMainWindow();
    if (!window) return;
    if (window.isMinimized()) window.restore();
    window.focus();
  });

  await app.whenReady();

  openDatabase();
  installAppProtocol(join(__dirname, '..', 'dist'));
  registerIpcHandlers();
  cancelDownloads(session.defaultSession);
  installNativeStreamReferer(session.defaultSession);

  // Ad blocking is loaded before the first window so no request escapes uBO.
  const adblock = await loadAdblockExtension();
  if (!adblock.loaded) {
    log.warn('running without an ad blocker; player ads will not be filtered');
  }

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => {
  closeDatabase();
});

void bootstrap().catch((error: unknown) => {
  log.error('Vela failed to start', error);
  app.quit();
});
