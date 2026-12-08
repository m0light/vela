import { AppError } from '../errors';
import { isAllowedExternalUrl } from '@/lib/security/provider-policy';

export { isAllowedExternalUrl as isSafeExternalUrl };

export function assertSafeExternalUrl(raw: string): string {
  if (!isAllowedExternalUrl(raw)) {
    throw new AppError('unsafe_url', 'That link is not allowed to open.');
  }
  return raw;
}

/** Jellyfin base URLs are user-provided; validate without opening them. */
export function isSafeServerUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    return (
      (url.protocol === 'http:' || url.protocol === 'https:') && !url.username && !url.password
    );
  } catch {
    return false;
  }
}
