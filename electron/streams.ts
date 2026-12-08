import type { Session } from 'electron';
import {
  hostMatches,
  providerHeadersFor,
  providerHeaderRule,
  type ProviderHeaderRule,
} from '../src/lib/playback/provider-declarations';
import { log } from './log';

/**
 * Some providers serve playlists and segments only to requests that carry
 * their own page as the referer. A renderer on `app://vela` cannot set that
 * header (fetch forbids it), but the shell can. Keep the override narrow:
 * known providers only, only while a native player is open, and only for the
 * request types the player uses.
 *
 * vidsrc.pm's VidPrime API/CDN additionally answers only its own origin and
 * returns that origin in `Access-Control-Allow-Origin`. While its native
 * session is active the shell rewrites the CORS response for the app, because
 * the app is the party making the request.
 *
 * The provider-specific rules live in the provider declaration. This module
 * only applies the active rule to requests while the native player is open.
 */

/** Vela's own traffic must keep its real origin. */
const EXEMPT_HOSTS: readonly string[] = [
  'themoviedb.org',
  'image.tmdb.org',
  'archive.org',
  'strem.io',
  'localhost',
  '127.0.0.1',
];

let active: ProviderHeaderRule | null = null;

function applies(details: { url: string; resourceType: string }): boolean {
  if (
    details.resourceType !== 'xhr' &&
    details.resourceType !== 'media' &&
    details.resourceType !== 'other'
  ) {
    return false;
  }

  let url: URL;
  try {
    url = new URL(details.url);
  } catch {
    return false;
  }

  return url.protocol === 'https:' && !EXEMPT_HOSTS.some((host) => hostMatches(url.hostname, host));
}

function removeRequestHeader(headers: Record<string, string>, name: string): void {
  const lower = name.toLowerCase();
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === lower) delete headers[key];
  }
}

function replaceResponseHeader(
  headers: Record<string, string[]>,
  name: string,
  values: string[],
): void {
  const lower = name.toLowerCase();
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === lower) delete headers[key];
  }
  headers[name] = values;
}

function removeResponseHeader(headers: Record<string, string[]>, name: string): void {
  const lower = name.toLowerCase();
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === lower) delete headers[key];
  }
}

/** `null` (or an unknown provider) turns the override off. */
export function setNativeStreamReferer(server: string | null): void {
  active = providerHeaderRule(server);
  log.debug('native stream referer', server ?? 'off');
}

export function installNativeStreamReferer(target: Session): void {
  target.webRequest.onBeforeSendHeaders((details, callback) => {
    const rule = active;
    if (!rule || !applies(details)) {
      callback({ requestHeaders: details.requestHeaders });
      return;
    }

    const requestHeaders = { ...details.requestHeaders };
    removeRequestHeader(requestHeaders, 'referer');
    removeRequestHeader(requestHeaders, 'origin');
    const headers = providerHeadersFor(rule, details.url);
    if (!headers) {
      callback({ requestHeaders: details.requestHeaders });
      return;
    }
    requestHeaders.Referer = headers.referer;
    requestHeaders.Origin = headers.origin;
    if (headers.sameSite) requestHeaders['Sec-Fetch-Site'] = 'same-site';
    if (rule.ajax) requestHeaders['X-Requested-With'] = 'XMLHttpRequest';
    callback({ requestHeaders });
  });

  target.webRequest.onHeadersReceived((details, callback) => {
    const rule = active;
    if (!rule?.relaxCors || !applies(details)) {
      if (details.responseHeaders) {
        callback({ responseHeaders: details.responseHeaders });
      } else {
        callback({});
      }
      return;
    }

    const responseHeaders = { ...(details.responseHeaders ?? {}) };
    // The provider only accepts its own origin, so the browser would reject
    // the response for `app://vela`. The shell is the trust boundary here.
    replaceResponseHeader(responseHeaders, 'Access-Control-Allow-Origin', ['*']);
    replaceResponseHeader(responseHeaders, 'Access-Control-Allow-Methods', ['GET, HEAD, OPTIONS']);
    replaceResponseHeader(responseHeaders, 'Access-Control-Allow-Headers', ['*']);
    // Wildcard origins cannot be combined with credentialed CORS.
    removeResponseHeader(responseHeaders, 'Access-Control-Allow-Credentials');
    callback({ responseHeaders });
  });
}
