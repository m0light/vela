import { ArrowLeft, ListVideo, LoaderCircle, RotateCcw, TriangleAlert } from 'lucide-react';
import { strings } from '@/lib/strings';
import { PlayerIcon } from './player-motion';

export interface PlayerStageProps {
  mode: 'resolving' | 'failed';
  title: string;
  episodeLabel?: string | null | undefined;
  artworkUrl?: string | null | undefined;
  sourceLabel: string | null | undefined;
  slow?: boolean | undefined;
  onCancel?: (() => void) | undefined;
  onRetry?: (() => void) | undefined;
  onChooseSource?: (() => void) | undefined;
  onBack?: (() => void) | undefined;
}

const PRIMARY_ACTION =
  'inline-flex h-control-md items-center gap-2 rounded-full bg-media-ink px-4 text-small font-semibold text-media-surface transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-media-ink';
const SECONDARY_ACTION =
  'inline-flex h-control-md items-center gap-2 rounded-full border border-media-border-strong bg-media-ink/5 px-4 text-small text-media-ink-muted transition-colors hover:bg-media-ink/10 hover:text-media-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-media-ink';

/**
 * The dark stage behind resolution and failure. It names the title, the
 * episode and the source, so a slow or failed resolve never looks like a
 * frozen video surface.
 */
export function PlayerStage({
  mode,
  title,
  episodeLabel,
  artworkUrl,
  sourceLabel,
  slow = false,
  onCancel,
  onRetry,
  onChooseSource,
  onBack,
}: PlayerStageProps): React.JSX.Element {
  const failed = mode === 'failed';
  const status = sourceLabel
    ? strings.title.sourceConnecting.replace('{server}', sourceLabel)
    : strings.title.sourceChoosing;

  return (
    <div className="absolute inset-0 z-player-overlay overflow-hidden bg-media-deep">
      {artworkUrl ? (
        <img
          src={artworkUrl}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 h-full w-full scale-110 object-cover opacity-20 blur-2xl"
        />
      ) : null}
      <div className="absolute inset-0 bg-gradient-to-b from-media-deep/70 via-media-deep/40 to-media-deep" />

      <div className="relative grid h-full place-items-center px-6 py-16">
        <div className="w-full max-w-md text-center">
          <p className="text-micro font-semibold uppercase tracking-[0.18em] text-media-ink-faint">
            {failed ? strings.title.sourceUnavailable : strings.title.playback}
          </p>
          <h2 className="mt-2 text-h3 font-semibold text-media-ink sm:text-h2">{title}</h2>
          {episodeLabel ? (
            <p className="mt-1 truncate text-small text-media-ink-muted">{episodeLabel}</p>
          ) : null}

          {failed ? (
            <div role="alert" className="mt-6">
              <span className="mx-auto grid size-12 place-items-center rounded-full border border-media-border bg-media-scrim text-[var(--danger)]">
                <PlayerIcon icon={TriangleAlert} size={22} press="none" />
              </span>
              <p className="mt-3 text-body-strong font-semibold text-media-ink">
                {sourceLabel ? strings.title.playbackUnavailableTitle : strings.title.noSourceWorked}
              </p>
              {sourceLabel ? (
                <p className="mt-1 text-small text-media-ink-muted">
                  {strings.title.source}: {sourceLabel}
                </p>
              ) : null}
              <p className="mx-auto mt-2 max-w-sm text-small leading-5 text-media-ink-faint">
                {strings.title.playbackUnavailableBody}
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                {onRetry ? (
                  <button type="button" onClick={onRetry} className={PRIMARY_ACTION}>
                    <PlayerIcon icon={RotateCcw} size={14} press="back" />
                    {strings.title.tryAgain}
                  </button>
                ) : null}
                {onChooseSource ? (
                  <button type="button" onClick={onChooseSource} className={SECONDARY_ACTION}>
                    <PlayerIcon icon={ListVideo} size={14} />
                    {strings.title.chooseServer}
                  </button>
                ) : null}
                {onBack ? (
                  <button type="button" onClick={onBack} className={SECONDARY_ACTION}>
                    <PlayerIcon
                      icon={ArrowLeft}
                      size={14}
                      press="back"
                      className="rtl:rotate-180"
                    />
                    {strings.title.backToTitle}
                  </button>
                ) : null}
              </div>
            </div>
          ) : (
            <div role="status" aria-live="polite" className="mt-6">
              <span className="mx-auto grid size-12 place-items-center rounded-full border border-media-border bg-media-scrim text-media-ink-muted">
                <PlayerIcon icon={LoaderCircle} size={22} press="none" className="animate-spin" />
              </span>
              <p className="mt-3 text-small text-media-ink-muted">{status}</p>

              {slow ? (
                <>
                  <p className="mt-4 text-small text-media-ink-faint">
                    {strings.title.slowSource}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                    {onChooseSource ? (
                      <button type="button" onClick={onChooseSource} className={SECONDARY_ACTION}>
                        <PlayerIcon icon={ListVideo} size={14} />
                        {strings.title.chooseServer}
                      </button>
                    ) : null}
                    {onCancel ? (
                      <button type="button" onClick={onCancel} className={SECONDARY_ACTION}>
                        {strings.title.cancel}
                      </button>
                    ) : null}
                  </div>
                </>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
