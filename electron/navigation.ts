import { app, type Session, type WebContents } from 'electron';
import { isAllowedEmbedHost, isAllowedExternalUrl } from '../src/lib/security/provider-policy';
import { log } from './log';

export { isAllowedExternalUrl as isSafeExternalUrl };

/**
 * The app shell must never navigate away. Embedded players live in iframes and
 * use their own origins, so a main-frame navigation is always an ad or a bug.
 */
export function isAllowedNavigation(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }

  if (url.protocol === 'app:') return true;
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;

  if (!app.isPackaged && url.hostname === 'localhost' && url.port === '1420') return true;

  return isAllowedEmbedHost(raw);
}

export function hardenWebContents(contents: WebContents): void {
  // Popunders: every window.open/target=_blank becomes a no-op.
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));

  contents.on('will-navigate', (event, url) => {
    if (isAllowedNavigation(url)) return;
    event.preventDefault();
    log.info('blocked top-level navigation', url);
  });

  // Vela never uses <webview>; a tag appearing means an embed tried to nest.
  contents.on('will-attach-webview', (event) => {
    event.preventDefault();
    log.info('blocked webview attachment');
  });
}

/** Players hide fake "download ready" prompts behind real downloads. */
export function cancelDownloads(session: Session): void {
  session.on('will-download', (event, item) => {
    event.preventDefault();
    log.info('cancelled download', item.getURL());
  });
}
