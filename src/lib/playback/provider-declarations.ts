import type { NativeServer } from './types';

/**
 * The single declaration of every streaming provider Vela knows about.
 *
 * A provider used to be a fact copied into the embed builder, the native
 * registry, the label menu, the settings schema, the shell's referer table and
 * the Electron allowlists. Each copy could disagree with the others. Keep the
 * identity here instead: hostnames, lanes, settings slot, embed route and the
 * shell header rule. Everything else derives from this list.
 */

interface ProviderEmbedBase {
  /** Host that actually serves the embed player, which may differ from the id. */
  host: string;
}

export interface ProviderRouteEmbed extends ProviderEmbedBase {
  kind: 'route';
  /** Prefix before the standard route, such as `/embed`. */
  pathPrefix?: string;
  /** Add `autoplay` and an optional resume query to the URL. */
  autoplayParam?: boolean;
  /** Query parameter that carries the resume position. */
  resumeParam?: string;
}

export interface ProviderSearchEmbed extends ProviderEmbedBase {
  kind: 'search';
  /** Search fallback path, without the query string. */
  searchPath: string;
  /** Query parameter that carries the title search. */
  searchParam: string;
}

export type ProviderEmbed = ProviderRouteEmbed | ProviderSearchEmbed;

export interface ProviderHeaderValues {
  referer: string;
  origin: string;
  /**
   * The stream host rejects requests whose Fetch Metadata says `cross-site`,
   * even when Origin names the player. The shell is the initiator, so it can
   * present the same-site value the player's own document would send.
   */
  sameSite?: boolean;
}

export interface ProviderHeaderOverride extends ProviderHeaderValues {
  /** Host (or a parent domain) this override applies to. */
  host: string;
  /** Optional path prefix, for hosts that serve both a wrapper and a player. */
  pathPrefix?: string;
}

export interface ProviderHeaderRule extends ProviderHeaderValues {
  /** Relax provider CORS responses so hls.js and the resolver can read them. */
  relaxCors?: boolean;
  /** Stamp the player's AJAX marker that some source APIs require. */
  ajax?: boolean;
  /**
   * Some providers split the embed wrapper, its player and its stream hosts
   * across sites with different header checks. The first matching override
   * wins; the rule's own referer/origin is the fallback.
   */
  overrides?: readonly ProviderHeaderOverride[];
}

export interface ProviderDeclaration {
  /** Embed host id, also the key used by the registry and shell rules. */
  id: string;
  /** Hostnames and aliases that identify this provider. */
  hosts: readonly string[];
  /** Hosts the shell may frame, navigate to or open externally. */
  frameHosts: readonly string[];
  /** The shell can resolve its stream and play it with Vela's own controls. */
  native: boolean;
  /** Label group: general providers take the general slot names, anime-first the anime ones. */
  group: 'general' | 'anime';
  /** Settings field that remembers the chosen lane, when lanes exist. */
  setting?: string | undefined;
  lanes: readonly NativeServer[];
  embed: ProviderEmbed;
  /** Referer/CORS rule injected by the Electron shell while this provider plays. */
  headers?: ProviderHeaderRule;
}

const VIDY_LANES = [
  { id: 'miami', name: 'Miami', region: 'US', audio: 'original', has4k: true },
  { id: 'boise', name: 'Boise', region: 'US', audio: 'original', has4k: true },
  { id: 'nashville', name: 'Nashville', region: 'US', audio: 'original', has4k: false },
  { id: 'chicago', name: 'Chicago', region: 'US', audio: 'original', has4k: false },
  { id: 'vegas', name: 'Vegas', region: 'US', audio: 'original', has4k: false },
  { id: 'reno', name: 'Reno', region: 'US', audio: 'original', has4k: false },
  { id: 'oakland', name: 'Oakland', region: 'US', audio: 'original', has4k: false },
  { id: 'seattle', name: 'Seattle', region: 'US', audio: 'original', has4k: false },
  { id: 'phoenix', name: 'Phoenix', region: 'US', audio: 'original', has4k: false },
  { id: 'atlanta', name: 'Atlanta', region: 'US', audio: 'original', has4k: false },
  { id: 'portland', name: 'Portland', region: 'US', audio: 'original', has4k: false },
  { id: 'austin', name: 'Austin', region: 'US', audio: 'original', has4k: false },
  { id: 'dallas', name: 'Dallas', region: 'US', audio: 'original', has4k: false },
  { id: 'munich', name: 'Munich', region: 'DE', audio: 'german', has4k: false },
  { id: 'berlin', name: 'Berlin', region: 'DE', audio: 'german', has4k: false },
  { id: 'paris', name: 'Paris', region: 'FR', audio: 'french', has4k: false },
  { id: 'delhi', name: 'Delhi', region: 'IN', audio: 'hindi', has4k: false },
  { id: 'cancun', name: 'Cancun', region: 'MX', audio: 'spanish', has4k: false },
] as const satisfies readonly NativeServer[];

const VIDSRC_LANES = [
  { id: 'h5kq', name: 'Titan', audio: 'original' },
  { id: 'x9pv', name: 'Helix', audio: 'original' },
  { id: 'p9fx', name: 'Prime', audio: 'original' },
  { id: 'w7dn', name: 'Orion', audio: 'original' },
  { id: 'b4tz', name: 'Nova', audio: 'original' },
  { id: 'c7hw', name: 'Atlas', audio: 'original' },
  { id: 'd2lx', name: 'Lyra', audio: 'original' },
  { id: 'vjej', name: 'Zenith', audio: 'original', region: 'EN' },
] as const satisfies readonly NativeServer[];

const VIDNEST_LANES = [
  { id: 'beta', name: 'Beta', audio: 'original' },
  { id: 'lamda', name: 'Lamda', audio: 'original' },
  { id: 'prime', name: 'Prime', audio: 'original' },
  { id: 'sigma', name: 'Sigma', audio: 'original' },
  { id: 'delta', name: 'Delta', audio: 'hindi' },
  { id: 'alfa', name: 'Alfa', audio: 'original' },
  { id: 'catflix', name: 'Catflix', audio: 'original' },
  { id: 'filxer', name: 'Filxer', audio: 'original' },
  { id: 'ophim', name: 'Ophim', audio: 'original' },
  { id: 'hexa', name: 'Hexa', audio: 'original' },
  { id: 'zeta', name: 'Zeta', audio: 'original' },
  { id: 'gama', name: 'Gama', audio: 'original' },
] as const satisfies readonly NativeServer[];

const VSEMBED_LANES = [
  { id: 'server-1', name: 'Server 1', audio: 'original' },
  { id: 'server-2', name: 'Server 2', audio: 'original' },
] as const satisfies readonly NativeServer[];

const MEGAPLAY_LANES = [
  { id: 'sub', name: 'Sub', audio: 'original' },
  { id: 'dub', name: 'Dub', audio: 'original' },
] as const satisfies readonly NativeServer[];

const SETTLAR_LANES = [
  { id: 'sub', name: 'Sub', audio: 'original' },
  { id: 'dub', name: 'Dub', audio: 'original' },
] as const satisfies readonly NativeServer[];

export const VIDY_SERVERS = VIDY_LANES;
export const VIDSRC_SERVERS = VIDSRC_LANES;
export const VIDNEST_SERVERS = VIDNEST_LANES;
export const VSEMBED_SERVERS = VSEMBED_LANES;
export const MEGAPLAY_SERVERS = MEGAPLAY_LANES;
export const SETTLAR_SERVERS = SETTLAR_LANES;
/** VidSpark has no selectable lanes; the provider menu stays hidden. */
export const VIDSPARK_SERVERS: readonly NativeServer[] = [];

const STELLAR = 'https://stellarconductornexus.com';
const VSEMBED = 'https://vsembed.ru';

/**
 * Registry order is also lane priority: mirrors inside a provider are listed
 * best-first, and an earlier provider is preferred before anything is measured.
 */
export const PROVIDER_DECLARATIONS = [
  {
    id: 'vidy.st',
    hosts: ['vidy.st'],
    frameHosts: ['vidy.st'],
    native: true,
    group: 'general',
    setting: 'vidyServer',
    lanes: VIDY_LANES,
    embed: {
      kind: 'route',
      host: 'vidy.st',
      autoplayParam: true,
      resumeParam: 'progress',
    },
    headers: { referer: 'https://www.vidy.st/', origin: 'https://www.vidy.st' },
  },
  {
    id: 'vidsrc.pm',
    hosts: ['vidsrc.pm', 'vidprime.top'],
    frameHosts: ['vidsrc.pm', 'vidprime.top'],
    native: true,
    group: 'general',
    setting: 'vidsrcServer',
    lanes: VIDSRC_LANES,
    embed: { kind: 'route', host: 'vidsrc.pm', pathPrefix: '/embed' },
    headers: {
      referer: 'https://vidprime.top/',
      origin: 'https://vidprime.top',
      relaxCors: true,
    },
  },
  {
    id: 'vidspark.to',
    hosts: ['vidspark.to'],
    frameHosts: ['vidspark.to'],
    native: true,
    group: 'general',
    setting: undefined,
    lanes: [],
    embed: { kind: 'route', host: 'vidspark.to' },
    headers: {
      referer: 'https://vidspark.to/',
      origin: 'https://vidspark.to',
      relaxCors: true,
    },
  },
  {
    id: 'vidnest.fun',
    hosts: ['vidnest.fun'],
    frameHosts: ['vidnest.fun'],
    native: true,
    group: 'general',
    setting: 'vidnestServer',
    lanes: VIDNEST_LANES,
    embed: { kind: 'route', host: 'vidnest.fun' },
    headers: {
      referer: 'https://vidnest.fun/',
      origin: 'https://vidnest.fun',
      relaxCors: true,
    },
  },
  {
    id: 'vsembed.ru',
    hosts: ['vsembed.ru', 'stellarconductornexus.com'],
    // The wrapper and player live behind the embed host; Stellar is an API
    // origin, not a page the shell frames or navigates to.
    frameHosts: ['vsembed.ru'],
    native: true,
    group: 'general',
    setting: 'vsembedServer',
    lanes: VSEMBED_LANES,
    embed: { kind: 'route', host: 'vsembed.ru', pathPrefix: '/embed' },
    headers: {
      referer: `${STELLAR}/`,
      origin: STELLAR,
      relaxCors: true,
      overrides: [
        {
          host: 'stellarconductornexus.com',
          pathPrefix: '/embed/player/',
          referer: `${STELLAR}/`,
          origin: STELLAR,
        },
        {
          host: 'stellarconductornexus.com',
          referer: `${VSEMBED}/`,
          origin: VSEMBED,
        },
        {
          host: 'vsembed.ru',
          referer: `${VSEMBED}/`,
          origin: VSEMBED,
        },
      ],
    },
  },
  {
    id: 'megaplay.buzz',
    hosts: ['megaplay.buzz', 'kotoplay.to'],
    frameHosts: ['megaplay.buzz', 'kotoplay.to'],
    native: true,
    group: 'anime',
    setting: 'megaplayServer',
    lanes: MEGAPLAY_LANES,
    embed: {
      kind: 'search',
      host: 'kotoplay.to',
      searchPath: '/search',
      searchParam: 'keyword',
    },
    headers: {
      referer: 'https://megaplay.buzz/',
      origin: 'https://megaplay.buzz',
      relaxCors: true,
      ajax: true,
      overrides: [
        {
          host: 'kotoplay.to',
          referer: 'https://kotoplay.to/',
          origin: 'https://kotoplay.to',
        },
      ],
    },
  },
  {
    id: 'settlar.io',
    hosts: ['settlar.io', 'anipm.pk', 'embed.settlar.io', 'media.settlar.io'],
    frameHosts: ['settlar.io', 'anipm.pk'],
    native: true,
    group: 'anime',
    setting: 'settlarServer',
    lanes: SETTLAR_LANES,
    embed: {
      kind: 'search',
      host: 'anipm.pk',
      searchPath: '/search',
      searchParam: 'q',
    },
    headers: {
      referer: 'https://embed.settlar.io/',
      origin: 'https://embed.settlar.io',
      relaxCors: true,
      overrides: [
        {
          host: 'anipm.pk',
          referer: 'https://anipm.pk/',
          origin: 'https://anipm.pk',
        },
        {
          host: 'media.settlar.io',
          referer: 'https://embed.settlar.io/',
          origin: 'https://embed.settlar.io',
          sameSite: true,
        },
      ],
    },
  },
] as const satisfies readonly ProviderDeclaration[];

export type ProviderId = (typeof PROVIDER_DECLARATIONS)[number]['id'];
export type NativeServerSetting = Extract<
  (typeof PROVIDER_DECLARATIONS)[number]['setting'],
  string
>;

/** Default licensed embed player used when the caller does not pick one. */
export const DEFAULT_EMBED_HOST = 'vidy.st';

/** Providers whose catalogue is animation-first, in display order. */
export const ANIME_PROVIDERS: readonly string[] = PROVIDER_DECLARATIONS.filter(
  (provider) => provider.native && provider.group === 'anime',
).map((provider) => provider.id);

/** Every settings slot a provider can pin a lane with. */
export const LANE_SETTING_KEYS: readonly NativeServerSetting[] = PROVIDER_DECLARATIONS.flatMap(
  (provider) => (provider.setting ? [provider.setting] : []),
);

/** Hosts that resolve to every provider, in declaration order. */
export const LICENSED_EMBED_HOSTS: readonly string[] = PROVIDER_DECLARATIONS.map(
  (provider) => provider.id,
);

/** Providers whose stream the desktop shell can resolve for the native player. */
export const NATIVE_EMBED_HOSTS: readonly string[] = PROVIDER_DECLARATIONS.filter(
  (provider) => provider.native,
).map((provider) => provider.id);

const PROVIDER_BY_ID: ReadonlyMap<string, ProviderDeclaration> = new Map(
  PROVIDER_DECLARATIONS.map((provider) => [provider.id, provider] as const),
);

export function providerById(host: string | null | undefined): ProviderDeclaration | null {
  if (!host) return null;
  return PROVIDER_BY_ID.get(host) ?? null;
}

/** Canonical host form: lower-case, no leading `www.`, no trailing dot. */
export function canonicalHost(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/^www\./, '')
    .replace(/\.$/, '');
}

/** A known server id or alias, or `null` when the value is not a real host. */
export function knownEmbedHost(host: string | null | undefined): string | null {
  if (!host) return null;
  const cleaned = canonicalHost(host);
  for (const provider of PROVIDER_DECLARATIONS) {
    if (provider.id === cleaned) return provider.id;
    if (provider.hosts.some((candidate) => canonicalHost(candidate) === cleaned)) {
      return provider.id;
    }
  }
  return null;
}

/**
 * Resolve a stored settings value to a server id we can build a URL for.
 * Unknown values keep the historical default for display; provider lookup
 * uses `knownEmbedHost` so it never invents a provider.
 */
export function normalizeEmbedHost(host: string | null | undefined): string {
  return knownEmbedHost(host) ?? DEFAULT_EMBED_HOST;
}

export function supportsNativePlayback(host: string | null | undefined): boolean {
  const known = knownEmbedHost(host);
  return known ? NATIVE_EMBED_HOSTS.includes(known) : false;
}

/** Header rule for a provider, resolved through its aliases. */
export function providerHeaderRule(server: string | null | undefined): ProviderHeaderRule | null {
  const known = knownEmbedHost(server);
  if (!known) return null;
  return providerById(known)?.headers ?? null;
}

export function hostMatches(host: string, allowed: string): boolean {
  return host === allowed || host.endsWith(`.${allowed}`);
}

/**
 * Header values for one provider request. The first matching override wins;
 * the rule's own referer/origin is the fallback.
 */
export function providerHeadersFor(
  rule: ProviderHeaderRule | null,
  rawUrl: string,
): ProviderHeaderValues | null {
  if (!rule) return null;

  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return rule;
  }

  for (const override of rule.overrides ?? []) {
    if (!hostMatches(url.hostname, override.host)) continue;
    if (override.pathPrefix && !url.pathname.startsWith(override.pathPrefix)) continue;
    return override;
  }
  return rule;
}
