import { useEffect, useMemo, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { usePlatform } from '@/lib/platform/provider';
import {
  PROVIDER_DECLARATIONS,
  type ProviderDeclaration,
} from '@/lib/playback/provider-declarations';
import { nativeProvider } from '@/lib/playback/providers';
import type { NativeStream, NativeStreamRequest } from '@/lib/playback/types';
import { strings } from '@/lib/strings';

/**
 * The Android accept gate from MOBILE_PLATFORM_PLAN.md §1.4. It resolves every
 * declared provider on the device, then probes the playlist, variant, first
 * segment and AES key both with and without the provider referer. Run it on
 * hardware; desktop results are only a baseline because the TLS stack differs.
 *
 * General providers get the movie profile and anime-first providers get the
 * series profile. One title cannot exercise both catalogues.
 */

type ProbeStage = 'bare' | 'withReferer' | 'variant' | 'segment' | 'key';

interface Probe {
  status: number | null;
  ms: number;
  ok: boolean;
  detail: string;
}

interface ProviderResult {
  provider: string;
  strategy: 'native' | 'failed';
  resolveMs: number | null;
  lane: string | null;
  streamUrl: string | null;
  error: string | null;
  probes: Partial<Record<ProbeStage, Probe>>;
}

const MATRIX_TIMEOUT_MS = 45_000;

function absolute(value: string, base: string): string | null {
  try {
    const url = new URL(value.trim(), base);
    return url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

function variants(playlist: string, base: string): { url: string; height: number }[] {
  const lines = playlist.split(/\r?\n/);
  const found: { url: string; height: number }[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? '';
    if (!line.startsWith('#EXT-X-STREAM-INF')) continue;
    const next = lines.slice(index + 1).find((candidate) => candidate && !candidate.startsWith('#'));
    const url = next ? absolute(next, base) : null;
    if (!url) continue;
    const resolution = /RESOLUTION=(\d+)x(\d+)/.exec(line);
    found.push({ url, height: resolution?.[2] ? Number(resolution[2]) : 0 });
  }
  return found.sort((left, right) => right.height - left.height);
}

function firstSegment(playlist: string, base: string): string | null {
  const lines = playlist.split(/\r?\n/);
  let duration = 0;
  for (const line of lines) {
    const extinf = /^#EXTINF:([\d.]+)/.exec(line);
    if (extinf?.[1]) {
      duration = Number(extinf[1]);
      continue;
    }
    if (!line || line.startsWith('#')) continue;
    if (duration <= 0) continue;
    return absolute(line, base);
  }
  return null;
}

function aesKey(playlist: string, base: string): string | null {
  const match = /#EXT-X-(?:SESSION-)?KEY:[^\n]*URI="([^"]+)"/.exec(playlist);
  return match?.[1] ? absolute(match[1], base) : null;
}

async function probe(
  url: string,
  options: { range?: string; text?: boolean } = {},
): Promise<Probe & { text: string | null }> {
  const started = performance.now();
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), MATRIX_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      headers: {
        accept: 'application/vnd.apple.mpegurl, application/x-mpegURL, */*',
        ...(options.range ? { range: options.range } : {}),
      },
      signal: controller.signal,
      cache: 'no-store',
    });
    const text = options.text && response.ok ? await response.text() : null;
    if (!options.text) await response.arrayBuffer();
    return {
      status: response.status,
      ms: Math.round(performance.now() - started),
      ok: response.ok,
      detail: response.statusText || String(response.status),
      text,
    };
  } catch (error) {
    return {
      status: null,
      ms: Math.round(performance.now() - started),
      ok: false,
      detail: error instanceof Error ? error.message : String(error),
      text: null,
    };
  } finally {
    window.clearTimeout(timer);
  }
}

function buildRequest(
  tmdbId: number,
  mediaType: 'movie' | 'tv',
  title: string,
  year: number | null,
  season: number,
  episode: number,
): NativeStreamRequest {
  return {
    tmdbId,
    mediaType,
    titles: [title],
    ...(mediaType === 'tv' ? { season, episode } : {}),
    ...(year === null ? {} : { year }),
  };
}

function isPlaylist(stream: NativeStream): boolean {
  if (stream.format === 'hls' || stream.format === 'dash') return true;
  return /\.(m3u8|mpd)(?:$|[?#])/i.test(stream.url);
}

async function probeStream(
  stream: NativeStream,
  server: string,
  setReferer: (server: string | null) => Promise<void>,
): Promise<Partial<Record<ProbeStage, Probe>>> {
  const probes: Partial<Record<ProbeStage, Probe>> = {};
  const playlist = isPlaylist(stream);

  await setReferer(null);
  probes.bare = playlist
    ? await probe(stream.url, { text: true })
    : await probe(stream.url, { range: 'bytes=0-65535' });

  await setReferer(server);
  const withReferer = playlist
    ? await probe(stream.url, { text: true })
    : await probe(stream.url, { range: 'bytes=0-65535' });
  probes.withReferer = withReferer;

  if (!withReferer.text) return probes;

  const text = withReferer.text;
  const variant = variants(text, stream.url)[0];
  if (variant) {
    const variantProbe = await probe(variant.url, { text: true });
    probes.variant = variantProbe;
    if (variantProbe.text) {
      const segment = firstSegment(variantProbe.text, variant.url);
      if (segment) {
        probes.segment = await probe(segment, { range: 'bytes=0-65535' });
      }
      const key = aesKey(variantProbe.text, variant.url);
      if (key) probes.key = await probe(key, { range: 'bytes=0-255' });
    }
    return probes;
  }

  const segment = firstSegment(text, stream.url);
  if (segment) probes.segment = await probe(segment, { range: 'bytes=0-65535' });
  const key = aesKey(text, stream.url);
  if (key) probes.key = await probe(key, { range: 'bytes=0-255' });
  return probes;
}

function badgeFor(probe: Probe | undefined): React.JSX.Element {
  if (!probe) return <Badge variant="neutral">—</Badge>;
  if (probe.ok) return <Badge variant="success">{probe.status ?? 'OK'}</Badge>;
  return <Badge variant="danger">{probe.status ?? 'ERR'}</Badge>;
}

function ProviderRow({
  provider,
  result,
}: {
  provider: ProviderDeclaration;
  result?: ProviderResult | undefined;
}) {
  const probe = (stage: ProbeStage) => result?.probes[stage];

  return (
    <tr className="border-b border-border align-top">
      <td className="py-3 pe-4">
        <div className="font-semibold text-text">{provider.id}</div>
        <div className="micro text-faint">
          {provider.group} · {provider.lanes.length} lanes
        </div>
      </td>
      <td className="py-3 pe-4">
        {result ? (
          <Badge variant={result.strategy === 'native' ? 'success' : 'danger'}>
            {result.strategy}
          </Badge>
        ) : (
          <Badge variant="neutral">—</Badge>
        )}
      </td>
      <td className="py-3 pe-4 tabular-nums text-muted">
        {result?.resolveMs === null || result?.resolveMs === undefined
          ? '—'
          : `${result.resolveMs} ms`}
      </td>
      {(['bare', 'withReferer', 'variant', 'segment', 'key'] as const).map((stage) => (
        <td key={stage} className="py-3 pe-4">
          <div className="flex flex-col gap-1">
            {badgeFor(probe(stage))}
            {probe(stage) ? (
              <span className="micro text-faint">
                {probe(stage)?.ms} ms · {probe(stage)?.detail}
              </span>
            ) : null}
          </div>
        </td>
      ))}
    </tr>
  );
}

export function ProvidersScreen(): React.JSX.Element {
  const platform = usePlatform();
  const setReferer = platform.streams?.setReferer;
  const [movieTmdbId, setMovieTmdbId] = useState('550');
  const [movieTitle, setMovieTitle] = useState('Fight Club');
  const [movieYear, setMovieYear] = useState('1999');
  const [animeTmdbId, setAnimeTmdbId] = useState('95479');
  const [animeTitle, setAnimeTitle] = useState('Jujutsu Kaisen');
  const [animeYear, setAnimeYear] = useState('2020');
  const [animeSeason, setAnimeSeason] = useState('1');
  const [animeEpisode, setAnimeEpisode] = useState('1');
  const [running, setRunning] = useState(false);
  const [finished, setFinished] = useState(false);
  const [results, setResults] = useState<Record<string, ProviderResult>>({});

  const providerIds = useMemo(() => PROVIDER_DECLARATIONS.map((provider) => provider.id), []);

  useEffect(() => {
    if (!setReferer) return;
    return () => {
      void setReferer(null);
    };
  }, [setReferer]);

  const run = async (): Promise<void> => {
    if (!setReferer || running) return;
    const parsedMovie = Number(movieTmdbId);
    const parsedAnime = Number(animeTmdbId);
    if (
      !Number.isInteger(parsedMovie) ||
      parsedMovie <= 0 ||
      !Number.isInteger(parsedAnime) ||
      parsedAnime <= 0
    ) {
      return;
    }

    const movieRequest = buildRequest(
      parsedMovie,
      'movie',
      movieTitle,
      movieYear.trim() === '' ? null : Number(movieYear),
      0,
      0,
    );
    const animeRequest = buildRequest(
      parsedAnime,
      'tv',
      animeTitle,
      animeYear.trim() === '' ? null : Number(animeYear),
      Number(animeSeason),
      Number(animeEpisode),
    );

    setRunning(true);
    setFinished(false);
    setResults({});

    for (const provider of PROVIDER_DECLARATIONS) {
      const resolver = nativeProvider(provider.id);
      if (!resolver) continue;
      const request = provider.group === 'anime' ? animeRequest : movieRequest;

      const started = performance.now();
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), MATRIX_TIMEOUT_MS);
      try {
        await setReferer(provider.id);
        const stream = await resolver.resolve({ ...request, signal: controller.signal });
        const resolveMs = Math.round(performance.now() - started);
        const probes = await probeStream(stream, provider.id, setReferer);
        setResults((current) => ({
          ...current,
          [provider.id]: {
            provider: provider.id,
            strategy: 'native',
            resolveMs,
            lane: stream.lane,
            streamUrl: stream.url,
            error: null,
            probes,
          },
        }));
      } catch (error) {
        setResults((current) => ({
          ...current,
          [provider.id]: {
            provider: provider.id,
            strategy: 'failed',
            resolveMs: Math.round(performance.now() - started),
            lane: null,
            streamUrl: null,
            error: error instanceof Error ? error.message : String(error),
            probes: {},
          },
        }));
      } finally {
        window.clearTimeout(timer);
      }
    }

    await setReferer(null);
    setRunning(false);
    setFinished(true);
  };

  const copy = async (): Promise<void> => {
    await navigator.clipboard?.writeText(JSON.stringify(results, null, 2));
  };

  const playable = Object.values(results).filter(
    (result) => result.probes.withReferer?.ok && result.probes.segment?.ok,
  ).length;

  return (
    <div className="mx-auto w-full max-w-content px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="micro font-bold tracking-[0.24em] text-accent">DEV</p>
          <h1 className="mt-2 text-h2 font-semibold text-text">{strings.devProviders.title}</h1>
          <p className="mt-2 max-w-2xl text-body text-muted">{strings.devProviders.subtitle}</p>
        </div>
        <Badge variant={finished && playable === providerIds.length ? 'success' : 'neutral'}>
          {finished
            ? `${playable}/${providerIds.length}`
            : running
              ? strings.devProviders.running
              : '0/7'}
        </Badge>
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label={strings.devProviders.tmdbId}>
          <Input
            value={movieTmdbId}
            onChange={(event) => setMovieTmdbId(event.target.value)}
            inputMode="numeric"
          />
        </Field>
        <Field label={strings.devProviders.titleField}>
          <Input value={movieTitle} onChange={(event) => setMovieTitle(event.target.value)} />
        </Field>
        <Field label={strings.devProviders.year}>
          <Input
            value={movieYear}
            onChange={(event) => setMovieYear(event.target.value)}
            inputMode="numeric"
          />
        </Field>
        <div className="flex items-end pb-2 text-small text-muted">
          {strings.devProviders.generalTitle}
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Field label={strings.devProviders.tmdbId}>
          <Input
            value={animeTmdbId}
            onChange={(event) => setAnimeTmdbId(event.target.value)}
            inputMode="numeric"
          />
        </Field>
        <Field label={strings.devProviders.titleField}>
          <Input value={animeTitle} onChange={(event) => setAnimeTitle(event.target.value)} />
        </Field>
        <Field label={strings.devProviders.year}>
          <Input
            value={animeYear}
            onChange={(event) => setAnimeYear(event.target.value)}
            inputMode="numeric"
          />
        </Field>
        <Field label={strings.devProviders.season}>
          <Input
            value={animeSeason}
            onChange={(event) => setAnimeSeason(event.target.value)}
            inputMode="numeric"
          />
        </Field>
        <Field label={strings.devProviders.episode}>
          <Input
            value={animeEpisode}
            onChange={(event) => setAnimeEpisode(event.target.value)}
            inputMode="numeric"
          />
        </Field>
      </div>
      <p className="mt-2 text-small text-muted">{strings.devProviders.animeTitle}</p>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Button onClick={() => void run()} disabled={running || !setReferer}>
          {running ? strings.devProviders.running : strings.devProviders.run}
        </Button>
        <Button
          variant="secondary"
          onClick={() => void copy()}
          disabled={Object.keys(results).length === 0}
        >
          {strings.devProviders.copy}
        </Button>
        {!setReferer ? (
          <span className="text-small text-danger">{strings.devProviders.noStreams}</span>
        ) : null}
      </div>

      <p className="mt-4 text-small text-muted">
        {finished ? strings.devProviders.desktopNote : strings.devProviders.idle}
      </p>

      <div className="mt-8 overflow-x-auto rounded-2xl border border-border bg-bg-raised">
        <table className="w-full min-w-[900px] border-collapse text-start">
          <thead>
            <tr className="border-b border-border-strong text-start">
              {[
                strings.devProviders.provider,
                strings.devProviders.strategy,
                strings.devProviders.latency,
                strings.devProviders.bare,
                strings.devProviders.withReferer,
                strings.devProviders.variant,
                strings.devProviders.segment,
                strings.devProviders.key,
              ].map((label) => (
                <th
                  key={label}
                  className="py-3 pe-4 text-start micro font-semibold uppercase tracking-[0.08em] text-faint"
                >
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {PROVIDER_DECLARATIONS.map((provider) => (
              <ProviderRow key={provider.id} provider={provider} result={results[provider.id]} />
            ))}
          </tbody>
        </table>
      </div>

      {Object.values(results).some((result) => result.error) ? (
        <div className="mt-6 space-y-2">
          {Object.values(results)
            .filter((result) => result.error)
            .map((result) => (
              <p key={result.provider} className="text-small text-danger">
                <span className="font-semibold">{result.provider}</span>: {result.error}
              </p>
            ))}
        </div>
      ) : null}
    </div>
  );
}
