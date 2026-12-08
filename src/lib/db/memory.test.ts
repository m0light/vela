import { beforeEach, describe, expect, it } from 'vitest';
import { MemoryRepository } from './memory';

// Behaviour shared with SQLite is covered by repository.contract.test.ts.
// These cases are specific to the browser-preview adapter.
describe('MemoryRepository', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('seeds a default profile and resets back to it', async () => {
    const repo = new MemoryRepository();
    expect(await repo.profiles.list()).toHaveLength(1);

    await repo.profiles.create({ name: 'Extra' });
    expect(await repo.profiles.list()).toHaveLength(2);

    repo.reset();
    const profiles = await repo.profiles.list();
    expect(profiles).toHaveLength(1);
    expect(profiles[0]).toMatchObject({ id: 1, name: 'Me' });
  });

  it('persists the browser-preview snapshot under its key', async () => {
    const first = new MemoryRepository({ persistKey: 'vela.test.db' });
    await first.settings.set('theme', '"light"');
    await first.library.add({
      profileId: 1,
      mediaType: 'movie',
      tmdbId: 550,
      title: 'Fight Club',
    });

    const reloaded = new MemoryRepository({ persistKey: 'vela.test.db' });
    expect(await reloaded.settings.get('theme')).toBe('"light"');
    expect(await reloaded.library.list(1)).toEqual([
      expect.objectContaining({ tmdbId: 550, title: 'Fight Club' }),
    ]);
  });
});
