import { describe, expect, it } from 'vitest';
import {
  CSP_FRAME_SOURCES,
  EMBED_HOSTS,
  EXTERNAL_ALLOW,
  PLATFORM_EMBED_HOSTS,
  PLATFORM_EXTERNAL_ALLOW,
  PLATFORM_FRAME_SOURCES,
  PROVIDER_FRAME_HOSTS,
  isAllowedEmbedHost,
} from '@/lib/security/provider-policy';
import { DEFAULT_SETTINGS, settingsSchema } from '@/lib/settings/schema';
import { isSafeExternalUrl } from '@/lib/utils/url';
import {
  LICENSED_EMBED_HOSTS,
  NATIVE_EMBED_HOSTS,
  knownEmbedHost,
  supportsNativePlayback,
  vidlinkEmbedUrl,
} from '@/lib/utils/vidlink';
import {
  ANIME_PROVIDERS,
  canonicalHost,
  DEFAULT_EMBED_HOST,
  LANE_SETTING_KEYS,
  PROVIDER_DECLARATIONS,
  providerHeadersFor,
  providerHeaderRule,
} from './provider-declarations';
import { NATIVE_PROVIDERS, nativeProvider } from './providers';
import { SERVER_OPTIONS } from './server-labels';

describe('provider declaration', () => {
  it('declares every provider, host, lane and setting once', () => {
    const ids = PROVIDER_DECLARATIONS.map((provider) => provider.id);
    expect(new Set(ids).size).toBe(ids.length);

    const hosts = PROVIDER_DECLARATIONS.flatMap((provider) => provider.hosts);
    expect(new Set(hosts).size).toBe(hosts.length);

    for (const provider of PROVIDER_DECLARATIONS) {
      expect(provider.hosts as readonly string[]).toContain(provider.id);
      expect(provider.hosts as readonly string[]).toContain(provider.embed.host);
      expect(provider.frameHosts as readonly string[]).toContain(provider.id);
      expect(provider.frameHosts as readonly string[]).toContain(provider.embed.host);
      for (const frameHost of provider.frameHosts) {
        expect(provider.hosts as readonly string[]).toContain(frameHost);
      }

      const laneIds = provider.lanes.map((lane) => lane.id);
      expect(new Set(laneIds).size).toBe(laneIds.length);
    }

    expect(new Set(LANE_SETTING_KEYS).size).toBe(LANE_SETTING_KEYS.length);
    expect(ids).toContain(DEFAULT_EMBED_HOST);
  });

  it('drives the native registry and the label menu', () => {
    const native = PROVIDER_DECLARATIONS.filter((provider) => provider.native);

    expect(Object.keys(NATIVE_PROVIDERS)).toEqual(native.map((provider) => provider.id));
    expect(NATIVE_EMBED_HOSTS).toEqual(native.map((provider) => provider.id));
    expect(LICENSED_EMBED_HOSTS).toEqual(PROVIDER_DECLARATIONS.map((provider) => provider.id));
    expect(ANIME_PROVIDERS).toEqual(
      native.filter((provider) => provider.group === 'anime').map((provider) => provider.id),
    );

    expect(SERVER_OPTIONS.map((option) => option.label)).toEqual([
      'auto',
      'Wattson',
      'Wraith',
      'Pathfinder',
      'Horizon',
      'Lifeline',
      'Sparrow',
      'Valkyrie',
    ]);
    expect(SERVER_OPTIONS.slice(1).map((option) => option.id)).toEqual(
      native.map((provider) => provider.id),
    );
    expect(SERVER_OPTIONS.slice(1).map((option) => option.anime)).toEqual(
      native.map((provider) => provider.group === 'anime'),
    );

    for (const provider of native) {
      expect(NATIVE_PROVIDERS[provider.id]?.servers).toEqual(provider.lanes);
    }
  });

  it('derives the lane settings slots from the declaration', () => {
    const settings = settingsSchema.parse({});
    for (const key of LANE_SETTING_KEYS) {
      expect(settings[key]).toBe('auto');
    }

    const declaredSlots = Object.keys(settings)
      .filter((key) => key.endsWith('Server') && key !== 'preferredServer')
      .sort();
    expect(declaredSlots).toEqual([...LANE_SETTING_KEYS].sort());
    expect(DEFAULT_SETTINGS.vidyServer).toBe('auto');
  });

  it('resolves aliases, and refuses to turn an unknown host into Vidy', () => {
    for (const provider of PROVIDER_DECLARATIONS) {
      expect(knownEmbedHost(provider.id)).toBe(provider.id);
      for (const host of provider.hosts) {
        expect(knownEmbedHost(host)).toBe(provider.id);
        expect(knownEmbedHost(`www.${host}`)).toBe(provider.id);
      }
    }

    expect(knownEmbedHost('evil.example')).toBeNull();
    expect(nativeProvider('evil.example')).toBeNull();
    expect(supportsNativePlayback('evil.example')).toBe(false);
    expect(nativeProvider('vidprime.top')?.id).toBe('vidsrc.pm');
  });

  it('gives every native provider a shell header rule', () => {
    for (const provider of PROVIDER_DECLARATIONS.filter((entry) => entry.native)) {
      expect(provider.headers).toBeDefined();
      expect(providerHeaderRule(provider.id)).toEqual(provider.headers);
      for (const host of provider.hosts) {
        expect(providerHeaderRule(host)).toEqual(provider.headers);
      }
    }

    expect(providerHeaderRule('evil.example')).toBeNull();
    expect(providerHeaderRule('megaplay.buzz')?.ajax).toBe(true);
  });

  it('applies the first matching header override before the fallback', () => {
    const vsembed = providerHeaderRule('vsembed.ru');
    expect(
      providerHeadersFor(vsembed, 'https://stellarconductornexus.com/embed/player/abc'),
    ).toMatchObject({ origin: 'https://stellarconductornexus.com' });
    expect(
      providerHeadersFor(vsembed, 'https://stellarconductornexus.com/script.js'),
    ).toMatchObject({ origin: 'https://vsembed.ru' });
    expect(providerHeadersFor(vsembed, 'https://vsembed.ru/embed/movie/1')).toMatchObject({
      origin: 'https://vsembed.ru',
    });

    const settlar = providerHeaderRule('settlar.io');
    expect(providerHeadersFor(settlar, 'https://media.settlar.io/master.m3u8')).toMatchObject({
      sameSite: true,
    });
    expect(providerHeadersFor(settlar, 'https://anipm.pk/api/anime/search')).toMatchObject({
      origin: 'https://anipm.pk',
    });

    expect(providerHeadersFor(null, 'https://vidy.st/')).toBeNull();
  });

  it('keeps the CSP, navigation and external allowlist exactly in sync', () => {
    expect(EMBED_HOSTS).toEqual([...PLATFORM_EMBED_HOSTS, ...PROVIDER_FRAME_HOSTS]);
    expect(CSP_FRAME_SOURCES.split(' ')).toEqual([
      ...PLATFORM_FRAME_SOURCES,
      ...PROVIDER_FRAME_HOSTS.flatMap((host) => [`https://${host}`, `https://*.${host}`]),
    ]);
    expect(EXTERNAL_ALLOW.slice(PLATFORM_EXTERNAL_ALLOW.length)).toHaveLength(
      PROVIDER_FRAME_HOSTS.length,
    );

    for (const provider of PROVIDER_DECLARATIONS) {
      for (const host of provider.frameHosts) {
        const clean = canonicalHost(host);
        expect(EMBED_HOSTS).toContain(clean);
        expect(CSP_FRAME_SOURCES).toContain(`https://${clean}`);
        expect(CSP_FRAME_SOURCES).toContain(`https://*.${clean}`);
        expect(EXTERNAL_ALLOW.some((pattern) => pattern.test(`https://${clean}/test`))).toBe(true);
        expect(isSafeExternalUrl(`https://${clean}/test`)).toBe(true);
      }
    }

    expect(CSP_FRAME_SOURCES).not.toContain('evil.example');
    expect(isSafeExternalUrl('https://evil.example/')).toBe(false);
    expect(isAllowedEmbedHost('https://evil.example/')).toBe(false);
    expect(isAllowedEmbedHost('https://vidy.st/watch')).toBe(true);
    expect(isAllowedEmbedHost('https://www.vidy.st/watch')).toBe(true);
  });

  it('builds every declared embed route from the same declaration', () => {
    for (const provider of PROVIDER_DECLARATIONS) {
      const url = vidlinkEmbedUrl({ tmdbId: 550, host: provider.id });
      expect(url).not.toBeNull();
      expect(url?.startsWith(`https://${provider.embed.host}`)).toBe(true);
    }

    expect(vidlinkEmbedUrl({ tmdbId: 550, host: 'vidprime.top' })).toBe(
      'https://vidsrc.pm/embed/movie/550',
    );
  });
});
