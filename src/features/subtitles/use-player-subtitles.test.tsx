import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { AppError } from '@/lib/errors';
import { PlatformProvider } from '@/lib/platform/provider';
import type { SubtitlesAdapter } from '@/lib/platform/types';
import type { SubtitleSearchRequest } from '@/lib/subtitles';
import { createTestPlatform } from '@/test/render';
import { subtitleMediaKey, usePlayerSubtitles } from './use-player-subtitles';
import type { EmbeddedSubtitleTrack } from './types';

const media: SubtitleSearchRequest = {
  tmdbId: 27205,
  imdbId: 'tt1375666',
  mediaType: 'movie',
  titles: ['Inception'],
  year: '2010',
  season: null,
  episode: null,
};

const arabicSrt = `1
00:00:01,000 --> 00:00:03,000
مرحبا

2
00:00:04,000 --> 00:00:06,000
السلام عليكم`;

const longArabicSrt = Array.from({ length: 15 }, (_, index) => {
  const start = 10 + index * 5;
  const end = start + 2;
  const timestamp = (seconds: number): string =>
    `00:${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(
      2,
      '0',
    )},000`;
  return `${index + 1}\n${timestamp(start)} --> ${timestamp(end)}\nline ${index + 1}`;
}).join('\n\n');

function createSubtitlesAdapter(): SubtitlesAdapter {
  return {
    status: vi.fn().mockResolvedValue({
      openSubtitles: { configured: true, builtin: false, account: true },
      wyzie: { configured: false, builtin: false },
    }),
    search: vi.fn().mockResolvedValue([
      {
        provider: 'opensubtitles',
        fileId: 11,
        language: 'ar',
        label: 'Inception Arabic',
        release: 'Inception.Arabic',
        hearingImpaired: false,
        downloadCount: 100,
        format: 'srt',
      },
      {
        provider: 'opensubtitles',
        fileId: 12,
        language: 'en',
        label: 'Inception English',
        release: 'Inception.English',
        hearingImpaired: false,
        downloadCount: 50,
        format: 'srt',
      },
    ]),
    download: vi.fn().mockResolvedValue({
      fileName: 'inception.ar.srt',
      bytes: new TextEncoder().encode(arabicSrt),
    }),
    validateAccount: vi.fn().mockResolvedValue({ ok: true }),
    validateWyzieKey: vi.fn().mockResolvedValue(true),
  };
}

function createTwoArabicAdapter(srt = arabicSrt): SubtitlesAdapter {
  return {
    status: vi.fn().mockResolvedValue({
      openSubtitles: { configured: true, builtin: false, account: true },
      wyzie: { configured: false, builtin: false },
    }),
    search: vi.fn().mockResolvedValue([
      {
        provider: 'opensubtitles',
        fileId: 41,
        language: 'ar',
        label: 'Arabic A',
        release: 'Inception.Arabic.A',
        hearingImpaired: false,
        downloadCount: 200,
        format: 'srt',
      },
      {
        provider: 'opensubtitles',
        fileId: 42,
        language: 'ar',
        label: 'Arabic B',
        release: 'Inception.Arabic.B',
        hearingImpaired: false,
        downloadCount: 100,
        format: 'srt',
      },
    ]),
    download: vi.fn().mockResolvedValue({
      fileName: 'inception.ar.srt',
      bytes: new TextEncoder().encode(srt),
    }),
    validateAccount: vi.fn().mockResolvedValue({ ok: true }),
    validateWyzieKey: vi.fn().mockResolvedValue(true),
  };
}

function wrapper(platform: ReturnType<typeof createTestPlatform>) {
  return function Wrapper({ children }: { children: ReactNode }): React.JSX.Element {
    return <PlatformProvider platform={platform}>{children}</PlatformProvider>;
  };
}

describe('usePlayerSubtitles', () => {
  it('searches Arabic first and auto-selects the downloaded Arabic track', async () => {
    const subtitles = createSubtitlesAdapter();
    const platform = createTestPlatform({ subtitles });
    const { result } = renderHook(() => usePlayerSubtitles({ media, embeddedTracks: [] }), {
      wrapper: wrapper(platform),
    });

    await waitFor(() => expect(result.current.activeTrack?.id).toBe('opensubtitles:11'));
    await waitFor(() => expect(result.current.activeCues).toHaveLength(2));
    expect(subtitles.search).toHaveBeenCalledWith(media);
    expect(subtitles.download).toHaveBeenCalledWith({ provider: 'opensubtitles', fileId: 11 });
    expect(result.current.status).toBe('ready');
    expect(result.current.activeCues?.[0]?.text).toBe('مرحبا');
  });

  it('tries the next Arabic file when one download fails', async () => {
    const subtitles: SubtitlesAdapter = {
      status: vi.fn().mockResolvedValue({
        openSubtitles: { configured: true, builtin: false, account: true },
        wyzie: { configured: false, builtin: false },
      }),
      search: vi.fn().mockResolvedValue([
        {
          provider: 'opensubtitles',
          fileId: 21,
          language: 'ar',
          label: 'Bad Arabic',
          release: 'Bad.Arabic',
          hearingImpaired: false,
          downloadCount: 200,
          format: 'srt',
        },
        {
          provider: 'opensubtitles',
          fileId: 22,
          language: 'ar',
          label: 'Good Arabic',
          release: 'Good.Arabic',
          hearingImpaired: false,
          downloadCount: 100,
          format: 'srt',
        },
      ]),
      download: vi
        .fn()
        .mockImplementation(async (request: { provider: string; fileId?: number }) => {
          if (request.provider === 'opensubtitles' && request.fileId === 21) {
            throw new Error('bad file');
          }
          return {
            fileName: 'inception.ar.srt',
            bytes: new TextEncoder().encode(arabicSrt),
          };
        }),
      validateAccount: vi.fn().mockResolvedValue({ ok: true }),
      validateWyzieKey: vi.fn().mockResolvedValue(true),
    };
    const platform = createTestPlatform({ subtitles });
    const { result } = renderHook(() => usePlayerSubtitles({ media, embeddedTracks: [] }), {
      wrapper: wrapper(platform),
    });

    await waitFor(() => expect(result.current.activeTrack?.id).toBe('opensubtitles:22'));
    expect(subtitles.download).toHaveBeenCalledWith({ provider: 'opensubtitles', fileId: 21 });
    expect(subtitles.download).toHaveBeenCalledWith({ provider: 'opensubtitles', fileId: 22 });
    expect(result.current.selectError).toBeNull();
  });

  it('falls back to Wyzie when OpenSubtitles is out of downloads', async () => {
    const wyzieUrl = 'https://sub.wyzie.io/c/arabic';
    const subtitles: SubtitlesAdapter = {
      status: vi.fn().mockResolvedValue({
        openSubtitles: { configured: true, builtin: false, account: true },
        wyzie: { configured: true, builtin: false },
      }),
      search: vi.fn().mockResolvedValue([
        {
          provider: 'opensubtitles',
          fileId: 31,
          language: 'ar',
          label: 'Arabic',
          release: 'Arabic',
          hearingImpaired: false,
          downloadCount: 100,
          format: 'srt',
        },
        {
          provider: 'wyzie',
          url: wyzieUrl,
          language: 'ar',
          label: 'Arabic',
          release: 'Arabic',
          hearingImpaired: false,
          downloadCount: 50,
          format: 'srt',
        },
      ]),
      download: vi.fn().mockImplementation(async (request: { provider: string }) => {
        if (request.provider === 'opensubtitles') {
          throw new AppError('subtitle_quota_exceeded', undefined, 3600);
        }
        return {
          fileName: 'inception.ar.srt',
          bytes: new TextEncoder().encode(arabicSrt),
        };
      }),
      validateAccount: vi.fn().mockResolvedValue({ ok: true }),
      validateWyzieKey: vi.fn().mockResolvedValue(true),
    };
    const platform = createTestPlatform({ subtitles });
    const { result } = renderHook(() => usePlayerSubtitles({ media, embeddedTracks: [] }), {
      wrapper: wrapper(platform),
    });

    await waitFor(() => expect(result.current.activeTrack?.id).toBe('wyzie:sub.wyzie.io/c/arabic'));
    expect(result.current.selectError).toBeNull();
    expect(result.current.activeCues).toHaveLength(2);
    expect(subtitles.download).toHaveBeenCalledWith({ provider: 'opensubtitles', fileId: 31 });
    expect(subtitles.download).toHaveBeenCalledWith({ provider: 'wyzie', url: wyzieUrl });
  });

  it('uses Wyzie when OpenSubtitles is not configured', async () => {
    const wyzieUrl = 'https://sub.wyzie.io/c/abc?lang=ar';
    const subtitles: SubtitlesAdapter = {
      status: vi.fn().mockResolvedValue({
        openSubtitles: { configured: false, builtin: false, account: false },
        wyzie: { configured: true, builtin: false },
      }),
      search: vi.fn().mockResolvedValue([
        {
          provider: 'wyzie',
          url: wyzieUrl,
          language: 'ar',
          label: 'Inception Arabic',
          release: 'Inception.Arabic',
          hearingImpaired: false,
          downloadCount: 20,
          format: 'srt',
        },
      ]),
      download: vi.fn().mockResolvedValue({
        fileName: 'inception.ar.srt',
        bytes: new TextEncoder().encode(arabicSrt),
      }),
      validateAccount: vi.fn().mockResolvedValue({ ok: true }),
      validateWyzieKey: vi.fn().mockResolvedValue(true),
    };
    const platform = createTestPlatform({ subtitles });
    const { result } = renderHook(() => usePlayerSubtitles({ media, embeddedTracks: [] }), {
      wrapper: wrapper(platform),
    });

    await waitFor(() => expect(result.current.activeTrack?.id).toBe('wyzie:sub.wyzie.io/c/abc'));
    expect(subtitles.download).toHaveBeenCalledWith({ provider: 'wyzie', url: wyzieUrl });
    expect(result.current.activeTrack?.source).toBe('wyzie');
  });

  it('lets an embedded Arabic track win without downloading', async () => {
    const subtitles = createSubtitlesAdapter();
    const platform = createTestPlatform({ subtitles });
    const embedded: EmbeddedSubtitleTrack = {
      id: 'embedded:0',
      source: 'embedded',
      language: 'ar',
      label: 'Arabic',
      embeddedIndex: 0,
      forced: false,
      textTrack: null,
    };

    const { result } = renderHook(() => usePlayerSubtitles({ media, embeddedTracks: [embedded] }), {
      wrapper: wrapper(platform),
    });

    await waitFor(() => expect(result.current.activeTrack?.id).toBe('embedded:0'));
    expect(subtitles.download).not.toHaveBeenCalled();
  });

  it('keeps subtitles off after a manual Off choice', async () => {
    const subtitles = createSubtitlesAdapter();
    const platform = createTestPlatform({ subtitles });
    const embedded: EmbeddedSubtitleTrack = {
      id: 'embedded:0',
      source: 'embedded',
      language: 'ar',
      label: 'Arabic',
      embeddedIndex: 0,
      forced: false,
      textTrack: null,
    };

    const { result } = renderHook(() => usePlayerSubtitles({ media, embeddedTracks: [embedded] }), {
      wrapper: wrapper(platform),
    });

    await waitFor(() => expect(result.current.activeTrack?.id).toBe('embedded:0'));
    await act(async () => {
      await result.current.select(null);
    });
    expect(result.current.activeTrack).toBeNull();
  });

  it('clamps the offset to one minute', async () => {
    const subtitles = createSubtitlesAdapter();
    const platform = createTestPlatform({ subtitles });
    const { result } = renderHook(() => usePlayerSubtitles({ media, embeddedTracks: [] }), {
      wrapper: wrapper(platform),
    });

    act(() => result.current.setOffsetMs(99_999));
    expect(result.current.offsetMs).toBe(60_000);
    act(() => result.current.setOffsetMs(-99_999));
    expect(result.current.offsetMs).toBe(-60_000);
  });

  it('nudges the offset step by step and clamps the result', () => {
    const platform = createTestPlatform({ subtitles: createSubtitlesAdapter() });
    const { result } = renderHook(() => usePlayerSubtitles({ media, embeddedTracks: [] }), {
      wrapper: wrapper(platform),
    });

    act(() => result.current.nudgeOffsetMs(100));
    act(() => result.current.nudgeOffsetMs(100));
    expect(result.current.offsetMs).toBe(200);

    act(() => result.current.nudgeOffsetMs(-1_000));
    expect(result.current.offsetMs).toBe(-800);

    act(() => result.current.nudgeOffsetMs(99_999));
    expect(result.current.offsetMs).toBe(60_000);
  });

  it('keeps a separate offset for each subtitle track', async () => {
    const subtitles = createSubtitlesAdapter();
    const platform = createTestPlatform({ subtitles });
    const { result } = renderHook(() => usePlayerSubtitles({ media, embeddedTracks: [] }), {
      wrapper: wrapper(platform),
    });

    await waitFor(() => expect(result.current.activeTrack?.id).toBe('opensubtitles:11'));
    await waitFor(() => expect(result.current.activeCues).toHaveLength(2));
    act(() => result.current.setOffsetMs(1200));
    expect(result.current.offsetMs).toBe(1200);

    await act(async () => {
      await result.current.select('opensubtitles:12');
    });
    await waitFor(() => expect(result.current.activeTrack?.id).toBe('opensubtitles:12'));
    expect(result.current.offsetMs).toBe(0);

    act(() => result.current.setOffsetMs(-800));
    expect(result.current.offsetMs).toBe(-800);

    await act(async () => {
      await result.current.select('opensubtitles:11');
    });
    await waitFor(() => expect(result.current.activeTrack?.id).toBe('opensubtitles:11'));
    expect(result.current.offsetMs).toBe(1200);
  });

  it('keeps the online list order when the viewer selects another file', async () => {
    const platform = createTestPlatform({ subtitles: createTwoArabicAdapter() });
    const { result } = renderHook(() => usePlayerSubtitles({ media, embeddedTracks: [] }), {
      wrapper: wrapper(platform),
    });

    await waitFor(() => expect(result.current.activeTrack?.id).toBe('opensubtitles:41'));
    expect(result.current.onlineTracks.map((track) => track.id)).toEqual([
      'opensubtitles:41',
      'opensubtitles:42',
    ]);

    await act(async () => {
      await result.current.select('opensubtitles:42');
    });

    await waitFor(() => expect(result.current.activeTrack?.id).toBe('opensubtitles:42'));
    expect(result.current.onlineTracks.map((track) => track.id)).toEqual([
      'opensubtitles:41',
      'opensubtitles:42',
    ]);
  });

  it('syncs the active file to the nearest cue on demand', async () => {
    const subtitles = createSubtitlesAdapter();
    const platform = createTestPlatform({ subtitles });
    const { result } = renderHook(() => usePlayerSubtitles({ media, embeddedTracks: [] }), {
      wrapper: wrapper(platform),
    });

    await waitFor(() => expect(result.current.activeTrack?.id).toBe('opensubtitles:11'));
    await waitFor(() => expect(result.current.activeCues).toHaveLength(2));

    act(() => result.current.syncAt(5));

    expect(result.current.offsetMs).toBe(1000);
    expect(result.current.syncNotice).toMatchObject({
      kind: 'synced',
      offsetMs: 1000,
      cueText: 'السلام عليكم',
    });
    await waitFor(async () => {
      const rows = await platform.db.subtitles.listSync(subtitleMediaKey(media), 'default');
      expect(rows).toEqual([
        expect.objectContaining({ trackId: 'opensubtitles:11', offsetMs: 1000 }),
      ]);
    });
  });

  it('rejects the active file and pins the next candidate', async () => {
    const subtitles = createTwoArabicAdapter();
    const platform = createTestPlatform({ subtitles });
    const { result } = renderHook(() => usePlayerSubtitles({ media, embeddedTracks: [] }), {
      wrapper: wrapper(platform),
    });

    await waitFor(() => expect(result.current.activeTrack?.id).toBe('opensubtitles:41'));
    act(() => result.current.rejectActiveTrack());
    await waitFor(() => expect(result.current.activeTrack?.id).toBe('opensubtitles:42'));
    await waitFor(async () => {
      const preference = await platform.db.subtitles.getPreference(
        subtitleMediaKey(media),
        'default',
      );
      expect(preference?.trackId).toBe('opensubtitles:42');
    });
    expect(result.current.syncNotice).toMatchObject({ kind: 'rejected' });
  });

  it('auto-aligns a new file to the track that is already synced', async () => {
    const subtitles = createTwoArabicAdapter(longArabicSrt);
    const platform = createTestPlatform({ subtitles });
    const { result } = renderHook(() => usePlayerSubtitles({ media, embeddedTracks: [] }), {
      wrapper: wrapper(platform),
    });

    await waitFor(() => expect(result.current.activeTrack?.id).toBe('opensubtitles:41'));
    await waitFor(() => expect(result.current.activeCues).toHaveLength(15));
    act(() => result.current.setOffsetMs(1500));
    expect(result.current.offsetMs).toBe(1500);

    await act(async () => {
      await result.current.select('opensubtitles:42');
    });

    await waitFor(() => expect(result.current.activeTrack?.id).toBe('opensubtitles:42'));
    expect(result.current.offsetMs).toBe(1500);
    expect(result.current.syncNotice).toMatchObject({
      kind: 'aligned',
      offsetMs: 1500,
      confidence: 1,
    });
  });

  it('restores the pinned track, offset and cached cues on the next mount', async () => {
    const subtitles = createSubtitlesAdapter();
    const platform = createTestPlatform({ subtitles });
    const first = renderHook(() => usePlayerSubtitles({ media, embeddedTracks: [] }), {
      wrapper: wrapper(platform),
    });

    await waitFor(() => expect(first.result.current.activeTrack?.id).toBe('opensubtitles:11'));
    await waitFor(() => expect(first.result.current.activeCues).toHaveLength(2));
    await waitFor(async () => {
      expect(await platform.db.subtitles.getCachedTrack('opensubtitles:11')).not.toBeNull();
    });

    act(() => first.result.current.setOffsetMs(2300));
    await waitFor(async () => {
      const preference = await platform.db.subtitles.getPreference(
        subtitleMediaKey(media),
        'default',
      );
      expect(preference?.trackId).toBe('opensubtitles:11');
    });

    first.unmount();
    await waitFor(async () => {
      const rows = await platform.db.subtitles.listSync(subtitleMediaKey(media), 'default');
      expect(rows).toEqual([
        expect.objectContaining({ trackId: 'opensubtitles:11', offsetMs: 2300 }),
      ]);
    });

    const downloads = vi.mocked(subtitles.download).mock.calls.length;
    const second = renderHook(() => usePlayerSubtitles({ media, embeddedTracks: [] }), {
      wrapper: wrapper(platform),
    });

    await waitFor(() => expect(second.result.current.activeTrack?.id).toBe('opensubtitles:11'));
    expect(second.result.current.offsetMs).toBe(2300);
    await waitFor(() => expect(second.result.current.activeCues).toHaveLength(2));
    expect(subtitles.download).toHaveBeenCalledTimes(downloads);
  });

  it('reports an unavailable shell without breaking the player', async () => {
    const platform = createTestPlatform();
    const { result } = renderHook(() => usePlayerSubtitles({ media, embeddedTracks: [] }), {
      wrapper: wrapper(platform),
    });

    await waitFor(() => expect(result.current.status).toBe('unavailable'));
    expect(result.current.activeTrack).toBeNull();
  });

  it('auto-selects and lists engine-owned embedded tracks', async () => {
    const platform = createTestPlatform();
    const nativeTracks = [
      {
        id: 'text:1:0',
        source: 'native' as const,
        language: 'en',
        label: 'English',
        forced: false,
      },
      { id: 'text:2:0', source: 'native' as const, language: 'ar', label: 'Arabic', forced: false },
    ];
    const { result } = renderHook(
      () => usePlayerSubtitles({ media, embeddedTracks: [], nativeTracks }),
      { wrapper: wrapper(platform) },
    );

    await waitFor(() => expect(result.current.activeTrack?.id).toBe('text:2:0'));
    expect(result.current.embeddedTracks.map((track) => track.id)).toEqual([
      'text:1:0',
      'text:2:0',
    ]);
    // Native cues come from the engine timeline, not a downloaded file.
    expect(result.current.activeCues).toBeNull();

    act(() => void result.current.select(null));
    expect(result.current.activeTrack).toBeNull();
  });
});
