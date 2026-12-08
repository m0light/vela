import { Play, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui';
import type { Settings } from '@/lib/settings/schema';
import { useSettings } from '@/lib/settings/use-settings';
import { strings } from '@/lib/strings';
import {
  SUBTITLE_BACKGROUND_IDS,
  SUBTITLE_DEFAULT_BACKGROUND,
  SUBTITLE_DEFAULT_COLOR,
  SUBTITLE_DEFAULT_POSITION,
  SUBTITLE_DEFAULT_SIZE,
  SUBTITLE_FONT_FAMILIES,
  SUBTITLE_POSITIONS,
  SUBTITLE_SIZES,
  subtitleBackgroundStyle,
  subtitleFontStack,
  subtitlePositionPreviewPx,
  subtitleSizePreviewPx,
  type SubtitleBackground,
  type SubtitlePosition,
  type SubtitleSize,
} from '@/lib/subtitles';
import { SettingsRow, SettingsSelectRow } from '../settings-controls';
import { SettingsGroup, SettingsSection } from '../settings-layout';
import { useSettingsChange } from '../use-settings-change';

function SubtitlePreview({
  fontFamily,
  size,
  color,
  position,
  background,
}: {
  fontFamily: Settings['subtitleFontFamily'];
  size: SubtitleSize;
  color: string;
  position: SubtitlePosition;
  background: SubtitleBackground;
}): React.JSX.Element {
  const previewBottom = subtitlePositionPreviewPx(position);

  return (
    <div className="py-4 sm:py-5">
      <div className="mx-auto w-full max-w-xl">
        <div className="flex items-center justify-between gap-3 pb-2">
          <p className="micro text-faint">{strings.subtitles.preview}</p>
        </div>
        <div
          role="img"
          aria-label={strings.subtitles.preview}
          className="relative aspect-video overflow-hidden rounded-md border border-media-border bg-media"
        >
          <div aria-hidden="true" className="absolute inset-0 bg-media-art" />
          <div aria-hidden="true" className="absolute inset-0 bg-media-scrim opacity-40" />
          <Play
            aria-hidden="true"
            size={20}
            fill="currentColor"
            className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-media-ink-faint"
          />
          <span
            className="absolute inset-x-4 text-center"
            style={{
              bottom: `${previewBottom}px`,
              color,
              fontFamily: subtitleFontStack(fontFamily),
              fontSize: `${subtitleSizePreviewPx(size)}px`,
              lineHeight: 1.35,
              fontWeight: 500,
              ...subtitleBackgroundStyle(background),
            }}
          >
            {strings.settings.subtitlePreviewText}
          </span>
        </div>
      </div>
    </div>
  );
}

export function SubtitlesSection(): React.JSX.Element {
  const { settings, update } = useSettings();
  const change = useSettingsChange();

  const atDefault =
    settings.subtitleSize === SUBTITLE_DEFAULT_SIZE &&
    settings.subtitleFontFamily === 'system' &&
    settings.subtitleColor.toLowerCase() === SUBTITLE_DEFAULT_COLOR.toLowerCase() &&
    settings.subtitlePosition === SUBTITLE_DEFAULT_POSITION &&
    settings.subtitleBackground === SUBTITLE_DEFAULT_BACKGROUND;

  const reset = (): void => {
    update({
      subtitleSize: SUBTITLE_DEFAULT_SIZE,
      subtitleFontFamily: 'system',
      subtitleColor: SUBTITLE_DEFAULT_COLOR,
      subtitlePosition: SUBTITLE_DEFAULT_POSITION,
      subtitleBackground: SUBTITLE_DEFAULT_BACKGROUND,
    });
  };

  return (
    <SettingsSection
      id="subtitles"
      title={strings.settings.nav.subtitles}
      description={strings.settings.sectionDescriptions.subtitles}
      actions={
        <Button size="sm" variant="secondary" disabled={atDefault} onClick={reset}>
          <RotateCcw size={14} aria-hidden="true" />
          {strings.subtitles.reset}
        </Button>
      }
    >
      <SettingsGroup title={strings.settings.groups.subtitleStyle}>
        <SubtitlePreview
          fontFamily={settings.subtitleFontFamily}
          size={settings.subtitleSize}
          color={settings.subtitleColor}
          position={settings.subtitlePosition}
          background={settings.subtitleBackground}
        />
        <SettingsSelectRow
          label={strings.settings.subtitleFontFamily}
          value={settings.subtitleFontFamily}
          options={SUBTITLE_FONT_FAMILIES.map((option) => [option.id, option.label] as const)}
          onChange={(value) =>
            change('subtitleFontFamily', value as Settings['subtitleFontFamily'])
          }
        />
        <SettingsSelectRow
          label={strings.settings.subtitleFontSize}
          value={settings.subtitleSize}
          options={SUBTITLE_SIZES.map(
            (option) => [option.id, strings.subtitles.sizes[option.id]] as const,
          )}
          onChange={(value) => change('subtitleSize', value as SubtitleSize)}
        />
        <SettingsRow
          title={strings.settings.subtitleColor}
          control={
            <span className="flex items-center gap-2.5">
              <span className="font-mono text-caption uppercase text-muted">
                {settings.subtitleColor}
              </span>
              <input
                type="color"
                aria-label={strings.settings.subtitleColor}
                value={settings.subtitleColor.toLowerCase()}
                onChange={(event) => change('subtitleColor', event.target.value.toLowerCase())}
                className="size-control-lg cursor-pointer rounded-full border border-border bg-transparent p-0"
              />
            </span>
          }
        />
        <SettingsSelectRow
          label={strings.settings.subtitleBackground}
          value={settings.subtitleBackground}
          options={SUBTITLE_BACKGROUND_IDS.map(
            (id) => [id, strings.subtitles.backgrounds[id]] as const,
          )}
          onChange={(value) => change('subtitleBackground', value as SubtitleBackground)}
        />
      </SettingsGroup>

      <SettingsGroup title={strings.settings.groups.subtitlePlacement}>
        <SettingsSelectRow
          label={strings.settings.subtitlePosition}
          hint={strings.settings.subtitlePositionHint}
          value={settings.subtitlePosition}
          options={SUBTITLE_POSITIONS.map(
            (option) => [option.id, strings.subtitles.positions[option.id]] as const,
          )}
          onChange={(value) => change('subtitlePosition', value as SubtitlePosition)}
        />
      </SettingsGroup>
    </SettingsSection>
  );
}
