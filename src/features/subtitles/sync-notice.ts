import { strings } from '@/lib/strings';
import { formatSubtitleOffset } from './offset-format';
import type { SubtitleSyncNotice } from './types';

export interface SubtitleSyncNoticeText {
  title: string;
  detail?: string | undefined;
}

/** Shared copy for the player flash and the mobile captions sheet. */
export function subtitleSyncNoticeText(notice: SubtitleSyncNotice): SubtitleSyncNoticeText {
  switch (notice.kind) {
    case 'synced':
      return {
        title: `${strings.subtitles.synced} ${formatSubtitleOffset(notice.offsetMs)}`,
        detail: notice.cueText,
      };
    case 'aligned':
      return {
        title: `${strings.subtitles.autoSynced} ${formatSubtitleOffset(notice.offsetMs)}`,
        detail: `${Math.round(notice.confidence * 100)}% ${strings.subtitles.match}`,
      };
    case 'different-cut':
      return {
        title: strings.subtitles.differentCut,
        detail: `${Math.round(notice.confidence * 100)}% ${strings.subtitles.match}`,
      };
    case 'no-line':
      return { title: strings.subtitles.syncNoLine };
    case 'no-cues':
      return { title: strings.subtitles.syncNoCues };
    case 'rejected':
      return { title: strings.subtitles.tryingNext };
  }
}
