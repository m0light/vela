import { describe, expect, it } from 'vitest';
import { NATIVE_EMBED_HOSTS } from '@/lib/utils/vidlink';
import { NATIVE_PROVIDERS, nativeProvider, pinnedLanes } from './providers';

describe('native provider registry', () => {
  it('matches the embed hosts the UI marks as native', () => {
    expect(Object.keys(NATIVE_PROVIDERS).sort()).toEqual([...NATIVE_EMBED_HOSTS].sort());
  });

  it('resolves aliases back to a provider', () => {
    expect(nativeProvider('vidy.st')?.id).toBe('vidy.st');
    expect(nativeProvider('www.vidy.st')?.id).toBe('vidy.st');
    expect(nativeProvider('vidsrc.pm')?.id).toBe('vidsrc.pm');
    expect(nativeProvider('vidprime.top')?.id).toBe('vidsrc.pm');
    expect(nativeProvider('vidspark.to')?.id).toBe('vidspark.to');
    expect(nativeProvider('vidnest.fun')?.id).toBe('vidnest.fun');
    expect(nativeProvider('vsembed.ru')?.id).toBe('vsembed.ru');
    expect(nativeProvider('megaplay.buzz')?.id).toBe('megaplay.buzz');
    expect(nativeProvider('kotoplay.to')?.id).toBe('megaplay.buzz');
    expect(nativeProvider('settlar.io')?.id).toBe('settlar.io');
    expect(nativeProvider('anipm.pk')?.id).toBe('settlar.io');
    expect(nativeProvider('evil.example')).toBeNull();
    expect(nativeProvider('vidlink.pro')).toBeNull();
    expect(nativeProvider('viduki.net')).toBeNull();
    expect(nativeProvider(null)).toBeNull();
  });

  it('keeps only non-auto lanes a provider declares a setting for', () => {
    expect(
      pinnedLanes({
        vidyServer: 'miami',
        vidsrcServer: 'auto',
        megaplayServer: 'dub',
      }),
    ).toEqual({
      'vidy.st': 'miami',
      'megaplay.buzz': 'dub',
    });
  });
});
