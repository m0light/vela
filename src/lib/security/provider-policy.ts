import {
  canonicalHost,
  hostMatches,
  PROVIDER_DECLARATIONS,
} from '@/lib/playback/provider-declarations';

/**
 * Shell-level host policy, derived from the provider declarations.
 *
 * The Electron main process cannot import renderer components, but it can
 * import this pure module. Keeping the policy here lets the CSP, navigation
 * guard and external-link opener share one list instead of three copies that
 * drift apart.
 */

/** Embed platforms that are not streaming providers. */
export const PLATFORM_EMBED_HOSTS = [
  'youtube.com',
  'youtube-nocookie.com',
  'googlevideo.com',
] as const;

export const PLATFORM_FRAME_SOURCES = ['https://www.youtube-nocookie.com'] as const;

/** Sites Vela may open outside the app. CSP is defence in depth. */
export const PLATFORM_EXTERNAL_ALLOW: readonly RegExp[] = [
  /^https:\/\/(www\.)?themoviedb\.org\//i,
  /^https:\/\/(www\.)?imdb\.com\//i,
  /^https:\/\/(www\.)?justwatch\.com\//i,
  /^https:\/\/(www\.)?anilist\.co\//i,
  /^https:\/\/archive\.org\//i,
  /^https:\/\/[a-z0-9.-]+\.archive\.org\//i,
];

/** Unique frame hosts in declaration order. */
export const PROVIDER_FRAME_HOSTS: readonly string[] = [
  ...new Set(
    PROVIDER_DECLARATIONS.flatMap((provider) =>
      provider.frameHosts.map((host) => canonicalHost(host)),
    ),
  ),
];

/** Hosts Vela itself may show; provider entries also feed the CSP frame-src list. */
export const EMBED_HOSTS: readonly string[] = [...PLATFORM_EMBED_HOSTS, ...PROVIDER_FRAME_HOSTS];

export function isAllowedEmbedHost(raw: string): boolean {
  try {
    const url = new URL(raw);
    return EMBED_HOSTS.some((allowed) => hostMatches(url.hostname.toLowerCase(), allowed));
  } catch {
    return false;
  }
}

/** The `frame-src` directive of the app shell's CSP. */
export const CSP_FRAME_SOURCES: string = [
  ...PLATFORM_FRAME_SOURCES,
  ...PROVIDER_FRAME_HOSTS.flatMap((host) => [`https://${host}`, `https://*.${host}`]),
].join(' ');

function hostPattern(host: string): RegExp {
  const escaped = host.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^https://(?:[a-z0-9-]+\\.)*${escaped}/`, 'i');
}

/** Outbound links Vela is allowed to open in the user's browser. */
export const EXTERNAL_ALLOW: readonly RegExp[] = [
  ...PLATFORM_EXTERNAL_ALLOW,
  ...PROVIDER_FRAME_HOSTS.map(hostPattern),
];

export function isAllowedExternalUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:') return false;
    if (url.username || url.password) return false;
    return EXTERNAL_ALLOW.some((pattern) => pattern.test(url.href));
  } catch {
    return false;
  }
}
