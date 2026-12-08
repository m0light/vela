import { describe, expect, it } from 'vitest';
import { AppError } from '@/lib/errors';
import { subtitleDownloadErrorMessage } from './errors';

describe('subtitleDownloadErrorMessage', () => {
  it('explains an exhausted provider quota with the reset window', () => {
    const message = subtitleDownloadErrorMessage(
      new AppError('subtitle_quota_exceeded', undefined, 2 * 3600 + 5 * 60),
    );
    expect(message).toContain('daily download limit');
    expect(message).toContain('2 hours');
  });

  it('omits the reset hint when the API did not supply one', () => {
    expect(subtitleDownloadErrorMessage(new AppError('subtitle_quota_exceeded'))).toBe(
      "OpenSubtitles' daily download limit was reached.",
    );
  });

  it('tells the user to pick another file when it disappeared', () => {
    expect(subtitleDownloadErrorMessage(new AppError('not_found'))).toBe(
      'That subtitle is no longer available. Pick another one.',
    );
  });

  it('keeps the credential messages specific', () => {
    expect(subtitleDownloadErrorMessage(new AppError('missing_subtitle_account'))).toContain(
      'Sign in to OpenSubtitles',
    );
    expect(subtitleDownloadErrorMessage(new AppError('invalid_subtitle_account'))).toContain(
      'rejected that account',
    );
  });
});
