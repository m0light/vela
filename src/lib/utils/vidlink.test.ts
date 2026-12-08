import { describe, expect, it } from 'vitest';
import {
  LICENSED_EMBED_HOSTS,
  NATIVE_EMBED_HOSTS,
  normalizeEmbedHost,
  supportsNativePlayback,
  vidlinkEmbedUrl,
} from './vidlink';

describe('vidlinkEmbedUrl', () => {
  it('builds a movie embed URL that autoplays on the default host', () => {
    expect(vidlinkEmbedUrl({ tmdbId: 786892, autoplay: true })).toBe(
      'https://vidy.st/movie/786892?autoplay=true',
    );
  });

  it('builds a TV episode embed URL', () => {
    expect(
      vidlinkEmbedUrl({ tmdbId: 94997, mediaType: 'tv', season: 2, episode: 1, autoplay: true }),
    ).toBe('https://vidy.st/tv/94997/2/1?autoplay=true');
  });

  it('carries a resume position using Vidy progress', () => {
    expect(vidlinkEmbedUrl({ tmdbId: 786892, autoplay: true, startAtSeconds: 60 })).toBe(
      'https://vidy.st/movie/786892?autoplay=true&progress=60',
    );
  });

  it('builds VidSrc URLs under its embed route', () => {
    expect(vidlinkEmbedUrl({ tmdbId: 550, host: 'vidsrc.pm', autoplay: true })).toBe(
      'https://vidsrc.pm/embed/movie/550',
    );
    expect(
      vidlinkEmbedUrl({
        tmdbId: 1399,
        mediaType: 'tv',
        season: 1,
        episode: 2,
        host: 'vidsrc.pm',
      }),
    ).toBe('https://vidsrc.pm/embed/tv/1399/1/2');
  });

  it('builds VidSpark movie and TV URLs on the plain route', () => {
    expect(
      vidlinkEmbedUrl({
        tmdbId: 241002,
        mediaType: 'tv',
        season: 1,
        episode: 1,
        host: 'vidspark.to',
      }),
    ).toBe('https://vidspark.to/tv/241002/1/1');
    expect(vidlinkEmbedUrl({ tmdbId: 550, autoplay: true, host: 'vidspark.to' })).toBe(
      'https://vidspark.to/movie/550',
    );
  });

  it('builds VidNest movie and TV URLs on the plain route', () => {
    expect(
      vidlinkEmbedUrl({
        tmdbId: 241002,
        mediaType: 'tv',
        season: 1,
        episode: 1,
        host: 'vidnest.fun',
      }),
    ).toBe('https://vidnest.fun/tv/241002/1/1');
    expect(vidlinkEmbedUrl({ tmdbId: 550, autoplay: true, host: 'vidnest.fun' })).toBe(
      'https://vidnest.fun/movie/550',
    );
  });

  it('builds VsEmbed URLs under its embed route', () => {
    expect(vidlinkEmbedUrl({ tmdbId: 550, autoplay: true, host: 'vsembed.ru' })).toBe(
      'https://vsembed.ru/embed/movie/550',
    );
    expect(
      vidlinkEmbedUrl({ tmdbId: 1399, mediaType: 'tv', season: 1, episode: 1, host: 'vsembed.ru' }),
    ).toBe('https://vsembed.ru/embed/tv/1399/1/1');
  });

  it('falls back to KotoPlay search for the native-only MegaPlay server', () => {
    expect(
      vidlinkEmbedUrl({
        tmdbId: 209867,
        host: 'megaplay.buzz',
        query: "Frieren: Beyond Journey's End",
      }),
    ).toBe("https://kotoplay.to/search?keyword=Frieren%3A%20Beyond%20Journey's%20End");
    expect(vidlinkEmbedUrl({ tmdbId: 209867, host: 'megaplay.buzz' })).toBe('https://kotoplay.to/');
  });

  it('falls back to ani.pm search for the native-only Settlar server', () => {
    expect(
      vidlinkEmbedUrl({
        tmdbId: 34121,
        mediaType: 'tv',
        season: 1,
        episode: 1,
        host: 'settlar.io',
        query: 'Baccano!',
      }),
    ).toBe('https://anipm.pk/search?q=Baccano!');
    expect(vidlinkEmbedUrl({ tmdbId: 34121, host: 'settlar.io' })).toBe('https://anipm.pk/');
  });

  it('maps old host values to the server that now serves the player', () => {
    expect(normalizeEmbedHost('vidprime.top')).toBe('vidsrc.pm');
    expect(normalizeEmbedHost('kotoplay.to')).toBe('megaplay.buzz');
    expect(normalizeEmbedHost('www.kotoplay.to')).toBe('megaplay.buzz');
    expect(normalizeEmbedHost('anipm.pk')).toBe('settlar.io');
    expect(normalizeEmbedHost('www.anipm.pk')).toBe('settlar.io');
    expect(normalizeEmbedHost('embed.settlar.io')).toBe('settlar.io');
    expect(normalizeEmbedHost('nonsense.example')).toBe('vidy.st');
  });

  it('normalizes retired stored values without building their URLs', () => {
    // Retired because they never played: vidfast.vc crashed client-side,
    // player.vidzee.wtf refuses to be framed, and vixsrc.to answers 404 for
    // anime, Japanese titles and most new releases.
    expect(normalizeEmbedHost('vidfast.vc')).toBe('vidy.st');
    expect(normalizeEmbedHost('vidfast.pro')).toBe('vidy.st');
    expect(normalizeEmbedHost('player.vidzee.wtf')).toBe('vidy.st');
    expect(normalizeEmbedHost('vixsrc.to')).toBe('vidy.st');
    expect(normalizeEmbedHost('www.vixsrc.to')).toBe('vidy.st');
    expect(normalizeEmbedHost('vidlink.pro')).toBe('vidy.st');
    expect(normalizeEmbedHost('viduki.net')).toBe('vidy.st');
    expect(vidlinkEmbedUrl({ tmdbId: 550, autoplay: true, host: 'vidfast.vc' })).toBeNull();
    expect(vidlinkEmbedUrl({ tmdbId: 550, autoplay: true, host: 'vixsrc.to' })).toBeNull();
  });

  it('refuses to build a URL for an unknown host', () => {
    expect(vidlinkEmbedUrl({ tmdbId: 550, autoplay: true, host: 'evil.example' })).toBeNull();
  });

  it('only offers servers that are currently buildable', () => {
    expect(LICENSED_EMBED_HOSTS).toEqual([
      'vidy.st',
      'vidsrc.pm',
      'vidspark.to',
      'vidnest.fun',
      'vsembed.ru',
      'megaplay.buzz',
      'settlar.io',
    ]);
  });

  it('marks every resolvable server as native', () => {
    expect(NATIVE_EMBED_HOSTS).toEqual([
      'vidy.st',
      'vidsrc.pm',
      'vidspark.to',
      'vidnest.fun',
      'vsembed.ru',
      'megaplay.buzz',
      'settlar.io',
    ]);
    expect(supportsNativePlayback('vidy.st')).toBe(true);
    expect(supportsNativePlayback('www.vidy.st')).toBe(true);
    expect(supportsNativePlayback('vidsrc.pm')).toBe(true);
    expect(supportsNativePlayback('www.vidsrc.pm')).toBe(true);
    expect(supportsNativePlayback('vidprime.top')).toBe(true);
    expect(supportsNativePlayback('vidspark.to')).toBe(true);
    expect(supportsNativePlayback('vidnest.fun')).toBe(true);
    expect(supportsNativePlayback('vsembed.ru')).toBe(true);
    expect(supportsNativePlayback('megaplay.buzz')).toBe(true);
    expect(supportsNativePlayback('www.megaplay.buzz')).toBe(true);
    expect(supportsNativePlayback('kotoplay.to')).toBe(true);
    expect(supportsNativePlayback('settlar.io')).toBe(true);
    expect(supportsNativePlayback('anipm.pk')).toBe(true);
    expect(supportsNativePlayback('embed.settlar.io')).toBe(true);
    expect(supportsNativePlayback(null)).toBe(false);
    expect(supportsNativePlayback('')).toBe(false);
    expect(supportsNativePlayback('evil.example')).toBe(false);
  });

  it('disables autoplay when asked', () => {
    expect(vidlinkEmbedUrl({ tmdbId: 786892, autoplay: false })).toBe(
      'https://vidy.st/movie/786892?autoplay=false',
    );
  });

  it('defaults a TV title with missing episode metadata to season 1 episode 1', () => {
    expect(vidlinkEmbedUrl({ tmdbId: 1399, mediaType: 'tv', autoplay: true })).toBe(
      'https://vidy.st/tv/1399/1/1?autoplay=true',
    );
  });

  it('returns null for ids that cannot identify a movie', () => {
    expect(vidlinkEmbedUrl({ tmdbId: 0 })).toBeNull();
    expect(vidlinkEmbedUrl({ tmdbId: Number.NaN })).toBeNull();
  });
});
