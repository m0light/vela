import {
  hostMatches,
  providerHeadersFor,
  providerHeaderRule,
  type ProviderHeaderRule,
  type ProviderHeaderValues,
} from '@/lib/playback/provider-declarations';
import type { NativeHeaderRule } from '@/lib/playback/native-player-types';
import { decodeBase64 } from './decode-base64';
import type { NativeHttpMethod, NativeHttpResponse, VelaNativeBridge } from './bridge';

/**
 * The mobile equivalent of `electron/streams.ts`.
 *
 * A WebView fetch cannot set `Referer`/`Origin`, and the provider origins do
 * not send CORS headers for `https://localhost`. The native bridge answers
 * without CORS, and this shim applies the active provider's header rule before
 * every request. The declaration file remains the only source of truth; this
 * module never names a provider.
 */

/** Vela's own traffic must keep its real origin, same as the desktop shell. */
const EXEMPT_HOSTS: readonly string[] = [
  'themoviedb.org',
  'image.tmdb.org',
  'anilist.co',
  'archive.org',
  'strem.io',
  'opensubtitles.com',
  'opensubtitles.org',
  'wyzie.io',
  'localhost',
  '127.0.0.1',
];

const DEFAULT_TIMEOUT_MS = 45_000;

let activeRule: ProviderHeaderRule | null = null;

/** `null` (or an unknown provider) turns the provider override off. */
export function setNativeStreamReferer(server: string | null): void {
  activeRule = providerHeaderRule(server);
}

export function activeProviderReferer(): string | null {
  return activeRule?.referer ?? null;
}

function removeHeader(headers: Headers, name: string): void {
  headers.delete(name);
}

function applies(url: URL): boolean {
  if (url.protocol !== 'https:') return false;
  return !EXEMPT_HOSTS.some((host) => hostMatches(url.hostname, host));
}

function abortError(): Error {
  if (typeof DOMException === 'function') {
    return new DOMException('The operation was aborted.', 'AbortError');
  }
  const error = new Error('Aborted');
  error.name = 'AbortError';
  return error;
}

async function responseBody(
  response: NativeHttpResponse,
  method: NativeHttpMethod,
): Promise<BodyInit | null> {
  if (method === 'HEAD' || response.status === 204 || response.status === 304) return null;
  if (response.bodyEncoding === 'base64') {
    const bytes = await decodeBase64(response.body);
    // The decoder already returns an exact, unpadded view over its buffer.
    // Copy only when a view does not cover the whole buffer; a blind slice
    // would duplicate every segment on the main thread.
    if (bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength) {
      return bytes.buffer as ArrayBuffer;
    }
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  }
  return response.body;
}

function requestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `http-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function stringBody(body: BodyInit | null | undefined): string | undefined {
  if (body === null || body === undefined) return undefined;
  if (typeof body === 'string') return body;
  if (typeof URLSearchParams !== 'undefined' && body instanceof URLSearchParams) {
    return body.toString();
  }
  // Resolvers only send strings. Failing loudly is safer than pretending a
  // FormData or stream upload travelled over the bridge unchanged.
  throw new Error('The native HTTP bridge only supports text request bodies');
}

interface NormalizedRequest {
  url: string;
  method: NativeHttpMethod;
  headers: Headers;
  body: string | undefined;
}

async function normalize(
  input: RequestInfo | URL,
  init: RequestInit | undefined,
): Promise<NormalizedRequest> {
  const fromRequest = typeof Request !== 'undefined' && input instanceof Request ? input : null;
  let rawUrl: string;
  if (input instanceof URL) rawUrl = input.href;
  else if (typeof input === 'string') rawUrl = input;
  else rawUrl = input.url;

  const url = new URL(rawUrl);
  const method = (init?.method ?? fromRequest?.method ?? 'GET').toUpperCase() as NativeHttpMethod;
  const headers = new Headers(fromRequest?.headers);
  if (init?.headers) {
    new Headers(init.headers).forEach((value, key) => headers.set(key, value));
  }

  let body = stringBody(init?.body);
  if (body === undefined && fromRequest && method !== 'GET' && method !== 'HEAD') {
    body = await fromRequest.clone().text();
  }

  return { url: url.href, method, headers, body };
}

function attachProviderHeaders(headers: Headers, url: URL): void {
  const rule = activeRule;
  if (!rule || !applies(url)) return;

  const values = providerHeadersFor(rule, url.href);
  if (!values) return;

  removeHeader(headers, 'referer');
  removeHeader(headers, 'origin');
  headers.set('Referer', values.referer);
  headers.set('Origin', values.origin);
  if (values.sameSite) headers.set('Sec-Fetch-Site', 'same-site');
  if (rule.ajax) headers.set('X-Requested-With', 'XMLHttpRequest');
}

function headerValues(
  values: ProviderHeaderValues,
  ajax: boolean | undefined,
): Record<string, string> {
  const headers: Record<string, string> = {
    Referer: values.referer,
    Origin: values.origin,
  };
  if (values.sameSite) headers['Sec-Fetch-Site'] = 'same-site';
  if (ajax) headers['X-Requested-With'] = 'XMLHttpRequest';
  return headers;
}

/**
 * Headers for ExoPlayer, which fetches outside the renderer's fetch shim.
 *
 * The default map applies to every request; the rule list mirrors the
 * declaration's first-match overrides so a provider that uses a different
 * referer for its player and CDN hosts still works. Provider hostnames stay in
 * TypeScript: the native side only receives the resolved rules.
 */
export function nativeStreamHeaderRules(
  rawUrl: string,
): { headers: Record<string, string>; rules: NativeHeaderRule[] } | null {
  const rule = activeRule;
  if (!rule) return null;

  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }
  if (!applies(url)) return null;

  const rules: NativeHeaderRule[] = (rule.overrides ?? []).map((override) => ({
    host: override.host,
    ...(override.pathPrefix ? { pathPrefix: override.pathPrefix } : {}),
    headers: headerValues(override, rule.ajax),
  }));

  return { headers: headerValues(rule, rule.ajax), rules };
}

/**
 * `Response.url` is read-only and empty on a manually constructed body. Hls.js
 * uses it as the base for relative playlist URLs; without it every variant
 * resolves against `https://localhost` instead of the provider CDN.
 */
function withResponseUrl(response: Response, url: string): Response {
  Object.defineProperty(response, 'url', { value: url, configurable: true });
  return response;
}

/**
 * Returns a fetch-compatible function backed by the native HTTP bridge. The
 * production adapter installs it on `globalThis`; tests call it directly so
 * they never depend on the device.
 */
export function createNativeFetch(bridge: VelaNativeBridge): typeof fetch {
  return async function nativeFetch(
    input: RequestInfo | URL,
    init?: RequestInit,
  ): Promise<Response> {
    const signal =
      init?.signal ??
      (typeof Request !== 'undefined' && input instanceof Request ? input.signal : undefined);
    if (signal?.aborted) throw abortError();

    const id = requestId();
    const onAbort = (): void => {
      void bridge.httpCancel({ id }).catch(() => undefined);
    };
    // Attach before `normalize` yields: a resolver may abort while the body is
    // still being read, and the bridge request must not outlive it.
    signal?.addEventListener('abort', onAbort, { once: true });

    try {
      const request = await normalize(input, init);
      if (signal?.aborted) throw abortError();

      const url = new URL(request.url);
      attachProviderHeaders(request.headers, url);

      const headers: Record<string, string> = {};
      request.headers.forEach((value, key) => {
        headers[key] = value;
      });

      const response = await bridge.httpRequest({
        id,
        url: request.url,
        method: request.method,
        headers,
        body: request.body,
        timeoutMs: DEFAULT_TIMEOUT_MS,
        followRedirects: init?.redirect !== 'manual',
      });

      const responseHeaders = new Headers();
      for (const [key, value] of Object.entries(response.headers)) {
        responseHeaders.set(key, value);
      }

      return withResponseUrl(
        new Response(await responseBody(response, request.method), {
          status: response.status,
          statusText: '',
          headers: responseHeaders,
        }),
        response.finalUrl || request.url,
      );
    } finally {
      signal?.removeEventListener('abort', onAbort);
    }
  };
}

/** Installs the bridge fetch and returns a restore function. */
export function installNativeFetch(bridge: VelaNativeBridge): () => void {
  const original = globalThis.fetch;
  globalThis.fetch = createNativeFetch(bridge) as typeof fetch;
  return () => {
    globalThis.fetch = original;
  };
}
