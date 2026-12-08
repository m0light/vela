/**
 * Shell detection without importing an adapter. Capacitor injects a small
 * `window.Capacitor` global into the WebView; checking it here keeps the web
 * preview from eagerly loading `@capacitor/core` or the native bridge.
 */

export function isElectron(): boolean {
  return typeof window !== 'undefined' && window.vela?.platform === 'electron';
}

export function isNative(): boolean {
  if (typeof window === 'undefined') return false;
  const capacitor = window.Capacitor;
  if (!capacitor) return false;
  if (typeof capacitor.isNativePlatform === 'function') return capacitor.isNativePlatform();
  return capacitor.platform === 'android' || capacitor.platform === 'ios';
}
