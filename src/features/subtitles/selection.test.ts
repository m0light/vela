import { describe, expect, it } from 'vitest';
import type { OpenSubtitlesTrack, WyzieTrack } from '@/lib/subtitles';
import { chooseAutoSubtitleTrack, toOnlineTrack } from './selection';
import type { EmbeddedSubtitleTrack } from './types';

function embedded(id: string, language: string, forced = false): EmbeddedSubtitleTrack {
  return {
    id,
    source: 'embedded',
    language,
    label: language.toUpperCase(),
    embeddedIndex: Number(id.replace(/\D/g, '')) || 0,
    forced,
    textTrack: null,
  };
}

function online(fileId: number, language: string): OpenSubtitlesTrack {
  return {
    provider: 'opensubtitles',
    fileId,
    language,
    label: `Release ${fileId}`,
    release: `Release ${fileId}`,
    hearingImpaired: false,
    downloadCount: 10,
    format: 'srt',
  };
}

function wyzie(url: string, language: string): WyzieTrack {
  return {
    provider: 'wyzie',
    url,
    language,
    label: `Wyzie ${language}`,
    release: `Wyzie ${language}`,
    hearingImpaired: false,
    downloadCount: 5,
    format: 'srt',
  };
}

describe('automatic subtitle selection', () => {
  it('prefers embedded Arabic, then a non-forced Arabic track', () => {
    const forced = embedded('embedded:1', 'ar', true);
    const normal = embedded('embedded:2', 'ar');
    const choice = chooseAutoSubtitleTrack({
      embedded: [forced, normal],
      online: [toOnlineTrack(online(1, 'ar'))],
      status: 'ready',
      blockedProviders: [],
    });
    expect(choice?.id).toBe('embedded:2');
  });

  it('waits for Arabic OpenSubtitles before falling back to English embedded', () => {
    const english = embedded('embedded:0', 'en');
    const waiting = chooseAutoSubtitleTrack({
      embedded: [english],
      online: [],
      status: 'loading',
      blockedProviders: [],
    });
    expect(waiting).toBeNull();

    const arabic = toOnlineTrack(online(10, 'ar'));
    const chosen = chooseAutoSubtitleTrack({
      embedded: [english],
      online: [arabic],
      status: 'ready',
      blockedProviders: [],
    });
    expect(chosen?.id).toBe('opensubtitles:10');
  });

  it('uses English embedded when the search is complete and Arabic is absent', () => {
    const english = embedded('embedded:0', 'en');
    const chosen = chooseAutoSubtitleTrack({
      embedded: [english],
      online: [toOnlineTrack(online(20, 'en'))],
      status: 'ready',
      blockedProviders: [],
    });
    expect(chosen?.id).toBe('embedded:0');
  });

  it('falls back to English OpenSubtitles when nothing is embedded', () => {
    const chosen = chooseAutoSubtitleTrack({
      embedded: [],
      online: [toOnlineTrack(online(30, 'en'))],
      status: 'ready',
      blockedProviders: [],
    });
    expect(chosen?.id).toBe('opensubtitles:30');
  });

  it('does not wait for the network after an automatic online failure', () => {
    const english = embedded('embedded:0', 'en');
    const chosen = chooseAutoSubtitleTrack({
      embedded: [english],
      online: [toOnlineTrack(online(40, 'ar'))],
      status: 'ready',
      blockedProviders: ['opensubtitles'],
    });
    expect(chosen?.id).toBe('embedded:0');
  });

  it('tries the other provider after one fails', () => {
    const english = embedded('embedded:0', 'en');
    const chosen = chooseAutoSubtitleTrack({
      embedded: [english],
      online: [
        toOnlineTrack(online(41, 'ar')),
        toOnlineTrack(wyzie('https://sub.wyzie.io/c/ar', 'ar')),
      ],
      status: 'ready',
      blockedProviders: ['opensubtitles'],
    });
    expect(chosen?.id).toBe('wyzie:sub.wyzie.io/c/ar');
  });

  it('keeps a cached track eligible when its provider is blocked', () => {
    const arabic = toOnlineTrack(online(60, 'ar'));
    const chosen = chooseAutoSubtitleTrack({
      embedded: [],
      online: [arabic],
      status: 'ready',
      blockedProviders: ['opensubtitles'],
      cachedTrackIds: [arabic.id],
    });
    expect(chosen?.id).toBe(arabic.id);
  });

  it('does not resurrect a rejected cached track', () => {
    const arabic = toOnlineTrack(online(61, 'ar'));
    const chosen = chooseAutoSubtitleTrack({
      embedded: [],
      online: [arabic],
      status: 'ready',
      blockedProviders: [],
      cachedTrackIds: [arabic.id],
      excludedTrackIds: [arabic.id],
    });
    expect(chosen).toBeNull();
  });

  it('never auto-selects a forced embedded track', () => {
    const forced = embedded('embedded:1', 'ar', true);
    const english = embedded('embedded:2', 'en');
    const chosen = chooseAutoSubtitleTrack({
      embedded: [forced, english],
      online: [],
      status: 'ready',
      blockedProviders: [],
    });
    expect(chosen?.id).toBe('embedded:2');
  });

  it('tries the next Arabic file after a failed one', () => {
    const first = toOnlineTrack(online(42, 'ar'));
    const second = toOnlineTrack(online(43, 'ar'));
    const chosen = chooseAutoSubtitleTrack({
      embedded: [],
      online: [first, second],
      status: 'ready',
      blockedProviders: [],
      excludedTrackIds: [first.id],
    });
    expect(chosen?.id).toBe(second.id);
  });

  it('stops waiting for a slow search after the grace period', () => {
    const english = embedded('embedded:0', 'en');
    const chosen = chooseAutoSubtitleTrack({
      embedded: [english],
      online: [],
      status: 'loading',
      blockedProviders: [],
      graceExpired: true,
    });
    expect(chosen?.id).toBe('embedded:0');
  });

  it('never auto-selects a language other than Arabic or English', () => {
    expect(
      chooseAutoSubtitleTrack({
        embedded: [embedded('embedded:0', 'fr')],
        online: [toOnlineTrack(online(50, 'de'))],
        status: 'ready',
        blockedProviders: [],
      }),
    ).toBeNull();
  });

  it('maps online tracks to stable ids', () => {
    const track = toOnlineTrack(online(77, 'ar-SA'));
    expect(track.id).toBe('opensubtitles:77');
    expect(track.language).toBe('ar');
  });

  it('ignores the short-lived Wyzie token when building the track id', () => {
    const first = toOnlineTrack(wyzie('https://sub.wyzie.io/file/abc.srt?token=1', 'ar'));
    const second = toOnlineTrack(wyzie('https://sub.wyzie.io/file/abc.srt?token=2', 'ar'));
    expect(first.id).toBe('wyzie:sub.wyzie.io/file/abc.srt');
    expect(second.id).toBe(first.id);
  });
});
