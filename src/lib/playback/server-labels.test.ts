import { describe, expect, it } from 'vitest';
import { NATIVE_PROVIDERS } from './providers';
import { preferredProvider, SERVER_OPTIONS, serverLabel, serverSlot } from './server-labels';

const PROVIDER_OPTIONS = SERVER_OPTIONS.filter((option) => option.id !== 'auto');

describe('server slots', () => {
  it('offers auto first, then named general and anime servers', () => {
    expect(SERVER_OPTIONS[0]?.id).toBe('auto');
    expect(SERVER_OPTIONS[0]?.label).toBe('auto');

    const labels = PROVIDER_OPTIONS.map((option) => option.label);
    expect(labels.slice(0, 5)).toEqual([
      'Wattson',
      'Wraith',
      'Pathfinder',
      'Horizon',
      'Lifeline',
    ]);
    expect(labels.slice(5)).toEqual(['Sparrow', 'Valkyrie']);
  });

  it('maps every slot to a provider the registry knows', () => {
    for (const option of PROVIDER_OPTIONS) {
      expect(NATIVE_PROVIDERS[option.id]).toBeDefined();
    }
  });

  it('keeps the anime slots on the anime-first providers', () => {
    expect(PROVIDER_OPTIONS.filter((option) => option.anime).map((option) => option.id)).toEqual([
      'megaplay.buzz',
      'settlar.io',
    ]);
  });

  it('translates a stored provider id without exposing the host', () => {
    expect(serverLabel('vidy.st')).toBe('Wattson');
    expect(serverLabel('vidsrc.pm')).toBe('Wraith');
    expect(serverLabel('megaplay.buzz')).toBe('Sparrow');
    expect(serverLabel('settlar.io')).toBe('Valkyrie');
  });

  it('treats a missing or sentinel preference as auto', () => {
    expect(serverSlot('auto')).toBe('auto');
    expect(serverSlot(null)).toBe('auto');
    expect(serverSlot(undefined)).toBe('auto');
    expect(serverLabel('evil.example')).toBe('auto');
  });

  it('normalises aliases to the slot provider', () => {
    expect(serverSlot('vidprime.top')).toBe('vidsrc.pm');
    expect(serverSlot('anipm.pk')).toBe('settlar.io');
  });

  it('treats a retired or unknown host as auto instead of pinning a fallback', () => {
    expect(serverSlot('evil.example')).toBe('auto');
    expect(serverSlot('old-provider.test')).toBe('auto');
  });

  it('reports no pinned provider when the choice is auto', () => {
    expect(preferredProvider('auto')).toBeNull();
    expect(preferredProvider(undefined)).toBeNull();
    expect(preferredProvider('megaplay.buzz')).toBe('megaplay.buzz');
    expect(preferredProvider('vidprime.top')).toBe('vidsrc.pm');
  });
});
