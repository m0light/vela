/**
 * Compatibility entry point: user-facing copy now lives in `src/lib/i18n`.
 * Components keep importing `strings` from here so the locale switch stays an
 * implementation detail.
 */
export { strings, type AppErrorCode } from '@/lib/i18n';
