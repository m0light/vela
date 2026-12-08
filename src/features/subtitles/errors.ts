import { normalizeCmdError } from '@/lib/errors';
import { strings } from '@/lib/strings';

export function subtitleSearchErrorMessage(error: unknown): string {
  switch (normalizeCmdError(error).code) {
    case 'missing_subtitle_key':
      return strings.subtitles.keyMissing;
    case 'missing_subtitle_account':
      return strings.subtitles.accountMissing;
    case 'invalid_subtitle_account':
      return strings.subtitles.accountInvalid;
    case 'invalid_key':
      return strings.subtitles.invalidKey;
    case 'rate_limited':
      return strings.subtitles.rateLimited;
    case 'network':
      return strings.subtitles.networkFailed;
    case 'subtitle_quota_exceeded':
      return strings.subtitles.quotaExceeded;
    default:
      return strings.subtitles.searchFailed;
  }
}

export function subtitleDownloadErrorMessage(error: unknown): string {
  const normalized = normalizeCmdError(error);
  switch (normalized.code) {
    case 'missing_subtitle_key':
      return strings.subtitles.keyMissing;
    case 'missing_subtitle_account':
      return strings.subtitles.accountMissing;
    case 'invalid_subtitle_account':
      return strings.subtitles.accountInvalid;
    case 'invalid_key':
      return strings.subtitles.invalidKey;
    case 'rate_limited':
      return strings.subtitles.rateLimited;
    case 'network':
      return strings.subtitles.networkFailed;
    case 'not_found':
      return strings.subtitles.notAvailable;
    case 'subtitle_quota_exceeded': {
      const resetWindow = formatRetryWindow(normalized.retryAfter);
      return resetWindow
        ? `${strings.subtitles.quotaExceeded} ${strings.subtitles.quotaResetsIn} ${resetWindow}.`
        : strings.subtitles.quotaExceeded;
    }
    default:
      return strings.subtitles.downloadFailed;
  }
}

/** Keeps the quota hint short: "35 minutes", "3 hours" or "2 days". */
function formatRetryWindow(seconds: number | undefined): string | null {
  if (!seconds || seconds < 60) return null;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? 'hour' : 'hours'}`;
  const days = Math.round(hours / 24);
  return `${days} ${days === 1 ? 'day' : 'days'}`;
}
