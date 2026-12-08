/**
 * Subtitle appearance is expressed as presets, not raw pixels. The overlay
 * renders viewport-relative CSS so a phone in landscape and a desktop display
 * get a readable result from the same choice.
 */
export const SUBTITLE_FONT_FAMILY_IDS = ['system', 'inter', 'naskh', 'tahoma', 'mono'] as const;

export type SubtitleFontFamily = (typeof SUBTITLE_FONT_FAMILY_IDS)[number];

export interface SubtitleFontFamilyOption {
  id: SubtitleFontFamily;
  label: string;
  stack: string;
}

export const SUBTITLE_FONT_FAMILIES: readonly SubtitleFontFamilyOption[] = [
  {
    id: 'system',
    label: 'System default',
    stack:
      'system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans Arabic", "Noto Naskh Arabic", sans-serif',
  },
  {
    id: 'inter',
    label: 'Inter',
    stack: '"Inter Variable", Inter, system-ui, "Noto Sans Arabic", sans-serif',
  },
  {
    id: 'naskh',
    label: 'Noto Naskh Arabic',
    stack: '"Noto Naskh Arabic", "Traditional Arabic", "Times New Roman", serif',
  },
  {
    id: 'tahoma',
    label: 'Tahoma',
    stack: 'Tahoma, "Segoe UI", Arial, "Noto Sans Arabic", sans-serif',
  },
  {
    id: 'mono',
    label: 'Monospace',
    stack: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  },
];

export const SUBTITLE_SIZE_IDS = ['small', 'medium', 'large', 'xlarge'] as const;

export type SubtitleSize = (typeof SUBTITLE_SIZE_IDS)[number];

export interface SubtitleSizeOption {
  id: SubtitleSize;
  /** CSS font size, relative to the player height with readable clamps. */
  css: string;
  /** Representative size for the in-menu preview. */
  previewPx: number;
}

/**
 * The clamp floors keep a landscape phone readable when `vh` is short; the
 * ceilings stop a large desktop window from turning captions into headlines.
 */
export const SUBTITLE_SIZES: readonly SubtitleSizeOption[] = [
  { id: 'small', css: 'clamp(15px, 2.1vh, 26px)', previewPx: 16 },
  { id: 'medium', css: 'clamp(18px, 2.8vh, 34px)', previewPx: 21 },
  { id: 'large', css: 'clamp(22px, 3.6vh, 44px)', previewPx: 26 },
  { id: 'xlarge', css: 'clamp(27px, 4.5vh, 56px)', previewPx: 32 },
];

export const SUBTITLE_DEFAULT_SIZE: SubtitleSize = 'medium';

export const SUBTITLE_POSITION_IDS = ['bottom', 'lower', 'middle'] as const;

export type SubtitlePosition = (typeof SUBTITLE_POSITION_IDS)[number];

export interface SubtitlePositionOption {
  id: SubtitlePosition;
  /** CSS distance from the bottom of the player, relative to its height. */
  css: string;
  /** Representative distance for the in-menu/Settings previews. */
  previewBottomPx: number;
}

export const SUBTITLE_POSITIONS: readonly SubtitlePositionOption[] = [
  { id: 'bottom', css: 'clamp(24px, 5.5vh, 72px)', previewBottomPx: 10 },
  { id: 'lower', css: 'clamp(52px, 12vh, 150px)', previewBottomPx: 36 },
  { id: 'middle', css: 'clamp(88px, 21vh, 260px)', previewBottomPx: 78 },
];

export const SUBTITLE_DEFAULT_POSITION: SubtitlePosition = 'bottom';

export const SUBTITLE_BACKGROUND_IDS = ['none', 'soft', 'solid'] as const;

export type SubtitleBackground = (typeof SUBTITLE_BACKGROUND_IDS)[number];

export const SUBTITLE_DEFAULT_BACKGROUND: SubtitleBackground = 'none';

export interface SubtitleBackgroundStyle {
  backgroundColor?: string;
  padding?: string;
  borderRadius?: string;
  textShadow: string;
}

export const SUBTITLE_DEFAULT_COLOR = '#F8FAFA';
export const SUBTITLE_COLOR_PATTERN = /^#[0-9a-f]{6}$/i;

export function subtitleSizeCss(id: SubtitleSize): string {
  return SUBTITLE_SIZES.find((option) => option.id === id)?.css ?? SUBTITLE_SIZES[1]!.css;
}

export function subtitleSizePreviewPx(id: SubtitleSize): number {
  return (
    SUBTITLE_SIZES.find((option) => option.id === id)?.previewPx ?? SUBTITLE_SIZES[1]!.previewPx
  );
}

export function subtitlePositionCss(id: SubtitlePosition): string {
  return (
    SUBTITLE_POSITIONS.find((option) => option.id === id)?.css ?? SUBTITLE_POSITIONS[0]!.css
  );
}

export function subtitlePositionPreviewPx(id: SubtitlePosition): number {
  return (
    SUBTITLE_POSITIONS.find((option) => option.id === id)?.previewBottomPx ??
    SUBTITLE_POSITIONS[0]!.previewBottomPx
  );
}

export function subtitleBackgroundStyle(id: SubtitleBackground): SubtitleBackgroundStyle {
  if (id === 'soft') {
    return {
      backgroundColor: 'var(--media-scrim)',
      padding: '0.06em 0.5em',
      borderRadius: '0.35em',
      textShadow: 'var(--media-text-shadow)',
    };
  }
  if (id === 'solid') {
    return {
      backgroundColor: 'var(--media-scrim-heavy)',
      padding: '0.06em 0.5em',
      borderRadius: '0.35em',
      textShadow: 'none',
    };
  }
  return { textShadow: 'var(--media-text-shadow)' };
}

export function subtitleFontStack(id: string): string {
  return (
    SUBTITLE_FONT_FAMILIES.find((option) => option.id === id)?.stack ??
    SUBTITLE_FONT_FAMILIES[0]!.stack
  );
}
