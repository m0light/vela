/** Platform-correct modifier glyphs for shortcut hints. */
export function isMacPlatform(): boolean {
  if (typeof navigator === 'undefined') return false;
  const source = `${navigator.platform ?? ''} ${navigator.userAgent ?? ''}`;
  return /Mac|iPhone|iPad|iPod/i.test(source);
}

export function modifierKeyLabel(): string {
  return isMacPlatform() ? '⌘' : 'Ctrl';
}

export function paletteShortcutLabel(): string {
  return isMacPlatform() ? '⌘K' : 'Ctrl K';
}
