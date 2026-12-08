import { useEffect, useRef, useState } from 'react';
import { usePlatform } from '@/lib/platform/provider';
import {
  PLAYER_DISPLAY_MODES,
  playerDisplayModeLabel,
  type PlayerDisplayMode,
} from '@/lib/playback/display-mode';
import type {
  NativePlayerEvent,
  NativePlayerLevel,
  NativePlayerTrack,
} from '@/lib/playback/native-player-types';

/**
 * Dev-only acceptance harness for the native media surface.
 *
 * The Android shell renders ExoPlayer into a TextureView beneath this page,
 * so the page must paint no background while a stream is open. The native side
 * makes the WebView transparent in `playerOpen`; the `data-native-surface`
 * attribute clears the html/body paint. If the two do not line up, this page
 * shows the failure immediately as an opaque screen instead of video.
 */

const HLS_SAMPLE = 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8';
const DASH_SAMPLE = 'https://dash.akamaized.net/akamai/bbb_30fps/bbb_30fps.mpd';

interface SurfaceState {
  position: number;
  duration: number;
  playing: boolean;
  buffered: number;
  height: number | null;
}

const EMPTY_STATE: SurfaceState = {
  position: 0,
  duration: 0,
  playing: false,
  buffered: 0,
  height: null,
};

const controlClass =
  'rounded-full border border-media-border bg-media-scrim px-4 py-2 text-body-strong text-media-ink active:scale-[0.98] disabled:opacity-40';

export default function DevNativeSurfacePage(): React.JSX.Element {
  const platform = usePlatform();
  const player = platform.player;
  const [url, setUrl] = useState(HLS_SAMPLE);
  const [format, setFormat] = useState<'hls' | 'dash'>('hls');
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState('idle');
  const [state, setState] = useState<SurfaceState>(EMPTY_STATE);
  const [lastEvent, setLastEvent] = useState<NativePlayerEvent | null>(null);
  const [audioTracks, setAudioTracks] = useState<NativePlayerTrack[]>([]);
  const [subtitleTracks, setSubtitleTracks] = useState<NativePlayerTrack[]>([]);
  const [levels, setLevels] = useState<NativePlayerLevel[]>([]);
  const [selectedHeight, setSelectedHeight] = useState<number | null>(null);
  const [cueText, setCueText] = useState('');
  const [displayMode, setDisplayMode] = useState<PlayerDisplayMode>('fit');
  const openRef = useRef(false);
  const playerRef = useRef(player);
  playerRef.current = player;
  const platformRef = useRef(platform);
  platformRef.current = platform;

  useEffect(() => {
    if (!player) return;
    let active = true;
    let unsubscribe: (() => void) | null = null;

    void player
      .onEvent((event) => {
        if (!active) return;
        setLastEvent(event);
        if (event.type === 'position') {
          setState({
            position: event.positionSeconds,
            duration: event.durationSeconds,
            playing: event.playing,
            buffered: event.bufferedEndSeconds,
            height: event.videoHeight,
          });
          return;
        }
        if (event.type === 'ended') {
          setStatus('ended');
          setState((previous) => ({
            ...previous,
            position: event.positionSeconds,
            playing: false,
          }));
          return;
        }
        if (event.type === 'error') {
          setStatus(`Playback error: ${event.message ?? 'unknown'}`);
          setState((previous) => ({ ...previous, playing: false }));
          return;
        }
        if (event.type === 'tracks') {
          setAudioTracks(event.audio);
          setSubtitleTracks(event.subtitles);
          return;
        }
        if (event.type === 'levels') {
          setLevels(event.levels);
          setSelectedHeight(event.selectedHeight);
          return;
        }
        if (event.type === 'cues') {
          setCueText(event.text);
        }
      })
      .then((off) => {
        unsubscribe = off;
        if (!active) off();
      })
      .catch((error: unknown) => {
        if (!active) return;
        setStatus(
          `Event channel failed: ${error instanceof Error ? error.message : String(error)}`,
        );
      });

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [player]);

  useEffect(() => {
    return () => {
      if (!openRef.current) return;
      openRef.current = false;
      delete document.documentElement.dataset.nativeSurface;
      void playerRef.current?.close().catch(() => undefined);
      void platformRef.current.setOrientation?.('auto').catch(() => undefined);
    };
  }, []);

  const openSurface = async (): Promise<void> => {
    if (!player || openRef.current) return;
    openRef.current = true;
    document.documentElement.dataset.nativeSurface = 'true';
    setOpen(true);
    setStatus('opening');
    setState(EMPTY_STATE);
    setAudioTracks([]);
    setSubtitleTracks([]);
    setLevels([]);
    setSelectedHeight(null);
    setCueText('');
    try {
      await player.open({
        stream: url.trim(),
        format,
        startAtSeconds: 0,
        autoplay: true,
        server: null,
      });
      await player.setDisplayMode(displayMode);
      setStatus('open');
    } catch (error) {
      openRef.current = false;
      delete document.documentElement.dataset.nativeSurface;
      setOpen(false);
      setStatus(`Open failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  const closeSurface = async (): Promise<void> => {
    if (!player) return;
    openRef.current = false;
    try {
      await player.close();
      setStatus('closed');
    } catch (error) {
      setStatus(`Close failed: ${error instanceof Error ? error.message : String(error)}`);
    }
    void platform.setOrientation?.('auto').catch(() => undefined);
    delete document.documentElement.dataset.nativeSurface;
    setOpen(false);
  };

  const seekBy = (delta: number): void => {
    if (!player) return;
    setState((previous) => ({
      ...previous,
      position: Math.max(0, Math.min(previous.duration || Infinity, previous.position + delta)),
    }));
    void player.seek(Math.max(0, state.position + delta)).catch(() => undefined);
  };

  if (!open) {
    return (
      <div className="fixed inset-0 overflow-auto bg-media-deep p-6 text-media-ink">
        <div className="mx-auto flex w-full max-w-xl flex-col gap-4">
          <header>
            <p className="micro uppercase tracking-[0.18em] text-media-ink-faint">Dev harness</p>
            <h1 className="mt-1 text-h2 font-semibold">Native surface</h1>
            <p className="mt-2 text-body text-media-ink-muted">
              Opens a stream in the shell's ExoPlayer surface. The WebView above it stays
              transparent, so the React controls can float over native video.
            </p>
          </header>

          {player ? null : (
            <p className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-body">
              This shell has no native media engine. Open the Android debug build.
            </p>
          )}

          <label className="flex flex-col gap-1.5">
            <span className="text-caption text-media-ink-muted">Stream URL</span>
            <input
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              className="rounded-lg border border-media-border bg-media-surface px-3 py-2 font-mono text-caption text-media-ink"
            />
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className={controlClass}
              onClick={() => {
                setFormat('hls');
                setUrl(HLS_SAMPLE);
              }}
            >
              HLS sample
            </button>
            <button
              type="button"
              className={controlClass}
              onClick={() => {
                setFormat('dash');
                setUrl(DASH_SAMPLE);
              }}
            >
              DASH sample
            </button>
            <span className="text-caption text-media-ink-faint">format: {format}</span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              className={controlClass}
              disabled={!player}
              onClick={() => void openSurface()}
              data-testid="native-surface-open"
            >
              Open surface
            </button>
            <span className="text-caption text-media-ink-faint" data-testid="native-surface-status">
              {status}
            </span>
          </div>

          {lastEvent ? (
            <pre className="overflow-auto rounded-lg border border-media-border bg-media-surface p-3 text-micro text-media-ink-muted">
              {JSON.stringify(lastEvent, null, 2)}
            </pre>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div className="pointer-events-none fixed inset-0 flex flex-col justify-between text-media-ink">
      <div className="pointer-events-auto flex items-center gap-3 bg-media-scrim px-4 pb-3 pt-[calc(1rem+env(safe-area-inset-top,0px))]">
        <button
          type="button"
          className="grid size-control-md place-items-center rounded-full border border-media-border bg-media-scrim-strong text-media-ink"
          aria-label="Close native surface"
          onClick={() => void closeSurface()}
          data-testid="native-surface-close"
        >
          ×
        </button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-body-strong font-semibold">Native surface</p>
          <p
            className="truncate text-micro text-media-ink-faint"
            data-testid="native-surface-status"
          >
            {status} · {state.height ? `${state.height}p` : 'height unknown'}
          </p>
        </div>
      </div>

      <div className="pointer-events-auto bg-media-scrim px-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] pt-3">
        <div className="max-h-44 overflow-auto">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-micro uppercase tracking-[0.14em] text-media-ink-faint">
              Quality
            </span>
            <button
              type="button"
              className={controlClass}
              aria-pressed={selectedHeight === null}
              data-testid="native-surface-quality-auto"
              onClick={() => void player?.setQuality('auto')}
            >
              Auto
            </button>
            {levels.map((level) => (
              <button
                key={level.height}
                type="button"
                className={controlClass}
                aria-pressed={selectedHeight === level.height}
                onClick={() => void player?.setQuality(level.height)}
              >
                {level.height}p
              </button>
            ))}
          </div>
          {audioTracks.length > 0 ? (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span className="text-micro uppercase tracking-[0.14em] text-media-ink-faint">
                Audio
              </span>
              {audioTracks.map((track) => (
                <button
                  key={track.id}
                  type="button"
                  className={controlClass}
                  aria-pressed={track.selected}
                  onClick={() => void player?.setAudio(track.id)}
                >
                  {track.label}
                </button>
              ))}
            </div>
          ) : null}
          {subtitleTracks.length > 0 ? (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span className="text-micro uppercase tracking-[0.14em] text-media-ink-faint">
                Subs
              </span>
              <button
                type="button"
                className={controlClass}
                onClick={() => void player?.setSubtitle(null)}
              >
                Off
              </button>
              {subtitleTracks.map((track) => (
                <button
                  key={track.id}
                  type="button"
                  className={controlClass}
                  aria-pressed={track.selected}
                  onClick={() => void player?.setSubtitle(track.id)}
                >
                  {track.label}
                </button>
              ))}
            </div>
          ) : null}
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <span className="text-micro uppercase tracking-[0.14em] text-media-ink-faint">
              Display
            </span>
            {PLAYER_DISPLAY_MODES.map((mode) => (
              <button
                key={mode}
                type="button"
                className={controlClass}
                aria-pressed={displayMode === mode}
                onClick={() => {
                  setDisplayMode(mode);
                  void player?.setDisplayMode(mode);
                }}
              >
                {playerDisplayModeLabel(mode)}
              </button>
            ))}
          </div>
          {platform.setOrientation ? (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span className="text-micro uppercase tracking-[0.14em] text-media-ink-faint">
                Rotate
              </span>
              <button
                type="button"
                className={controlClass}
                data-testid="native-surface-landscape"
                onClick={() => void platform.setOrientation?.('landscape')}
              >
                Landscape
              </button>
              <button
                type="button"
                className={controlClass}
                data-testid="native-surface-portrait"
                onClick={() => void platform.setOrientation?.('portrait')}
              >
                Portrait
              </button>
              <button
                type="button"
                className={controlClass}
                data-testid="native-surface-auto-rotate"
                onClick={() => void platform.setOrientation?.('auto')}
              >
                Auto
              </button>
            </div>
          ) : null}
          {cueText ? (
            <p
              data-testid="native-surface-cue"
              className="mt-1.5 rounded bg-media-scrim-strong px-2 py-1 text-caption text-media-ink"
            >
              {cueText}
            </p>
          ) : null}
        </div>

        <div className="flex items-center justify-between gap-3 text-caption text-media-ink-muted">
          <span data-testid="native-surface-position">{state.position.toFixed(2)}s</span>
          <span>{state.duration.toFixed(2)}s</span>
          <span>{state.playing ? 'playing' : 'paused'}</span>
          <span>buffer {state.buffered.toFixed(1)}s</span>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button type="button" className={controlClass} onClick={() => void player?.pause()}>
            Pause
          </button>
          <button type="button" className={controlClass} onClick={() => void player?.play()}>
            Play
          </button>
          <button type="button" className={controlClass} onClick={() => seekBy(-10)}>
            −10s
          </button>
          <button type="button" className={controlClass} onClick={() => seekBy(10)}>
            +10s
          </button>
        </div>
      </div>
    </div>
  );
}
