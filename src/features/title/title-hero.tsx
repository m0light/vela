import { useMemo, useState } from 'react';
import { Link2, Star, ThumbsDown, ThumbsUp } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { Artwork } from '@/components/media/artwork';
import { usePosterTransitionTarget } from '@/components/media/poster-transition';
import { displayRating, formatVotes } from '@/components/media/rating';
import { IconButton, toastError, toastSuccess } from '@/components/ui';
import { useCachedImdbChartRating, useImdbRating } from '@/lib/api/imdb/hooks';
import { useProfile } from '@/lib/profile/provider';
import { usePlatform } from '@/lib/platform/provider';
import { useSettings } from '@/lib/settings/use-settings';
import { strings } from '@/lib/strings';
import { useLibraryToggle, useProgressList, useRating } from '@/features/library/use-library';
import { LibraryStatusMenu } from '@/features/library/status-menu';
import { isComplete, resumeAt } from '@/lib/playback/progress';
import { posterKey } from '@/lib/transitions/poster-transition';
import type { ProgressRow } from '@/lib/db/types';
import type { MediaDetail, Video } from '@/lib/types';
import { normalizeEmbedHost, vidlinkEmbedUrl } from '@/lib/utils/vidlink';
import { serverLabel } from '@/lib/playback/server-labels';
import { initials } from '@/lib/utils/initials';
import { countLabel, formatRuntime } from './format';
import { buildNativeSeries } from './series';
import { absoluteEpisodeNumber, nextEpisodeTarget, seasonTotals } from './seasons';
import { PlayerButton, type NativePlaybackRequest, type NativeSeries } from './player-dialog';
import { useSeasonEpisodes } from './use-title';
import { TrailerButton } from './trailer-dialog';

function DetailMeta({ detail }: { detail: MediaDetail }): React.JSX.Element {
  const totals = seasonTotals(detail.seasons);
  const seasons = totals?.seasons ?? detail.numberOfSeasons;
  const episodes = totals?.episodes ?? detail.numberOfEpisodes;
  const runtime = formatRuntime(detail.runtime);
  const fetchedRating = useImdbRating(detail, detail.imdbId, !detail.imdbRating);
  const chartRating = useCachedImdbChartRating(detail.mediaType, detail.imdbId);
  const rating = displayRating(detail, fetchedRating ?? chartRating);

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-small text-media-ink-muted">
      {detail.certification ? (
        <span className="rounded-md border border-media-border-strong px-1.5 py-0.5 text-caption font-semibold text-media-ink">
          {detail.certification}
        </span>
      ) : null}
      {detail.year ? <span>{detail.year}</span> : null}
      {runtime ? <span>{runtime}</span> : null}
      {detail.mediaType === 'tv' && typeof seasons === 'number' && seasons > 0 ? (
        <span>{countLabel(seasons, strings.title.season, strings.title.seasonPlural)}</span>
      ) : null}
      {detail.mediaType === 'tv' && typeof episodes === 'number' && episodes > 0 ? (
        <span>{countLabel(episodes, strings.title.episode, strings.title.episodePlural)}</span>
      ) : null}
      {rating ? (
        <span className="inline-flex items-center gap-1.5 font-medium text-media-ink">
          <Star size={13} aria-hidden="true" fill="currentColor" className="text-[var(--star)]" />
          {rating.value.toFixed(1)}
          <span className="font-normal text-media-ink-faint">{rating.label}</span>
        </span>
      ) : null}
      {rating && rating.votes > 0 ? (
        <span className="text-media-ink-faint">
          {formatVotes(rating.votes)} {strings.title.votes}
        </span>
      ) : null}
    </div>
  );
}

export function TitleHero({
  detail,
  trailer,
}: {
  detail: MediaDetail;
  trailer: Video | null;
}): React.JSX.Element {
  const platform = usePlatform();
  const { activeProfile } = useProfile();
  const { settings } = useSettings();
  const progress = useProgressList();
  const rating = useRating(detail.mediaType, detail.id);
  const [shareBusy, setShareBusy] = useState(false);
  const [params] = useSearchParams();
  const posterTransition = usePosterTransitionTarget(
    posterKey(detail.mediaType, detail.id),
    'content',
  );

  const server = normalizeEmbedHost(settings.preferredServer);
  const firstSeason = detail.seasons?.find((season) => season.seasonNumber > 0);
  const titleRows = progress.rows.filter(
    (row) => row.mediaType === detail.mediaType && row.tmdbId === detail.id,
  );
  // Rows arrive newest first. The newest row decides whether the viewer is
  // mid-episode (resume it) or just finished (offer the next episode).
  const latestRow = titleRows[0];
  const resumeRow =
    latestRow && !isComplete(latestRow.positionSeconds, latestRow.durationSeconds)
      ? latestRow
      : undefined;
  const library = useLibraryToggle(detail, {
    finished:
      detail.mediaType === 'movie' &&
      latestRow !== undefined &&
      isComplete(latestRow.positionSeconds, latestRow.durationSeconds),
  });
  const nextAfterLatest =
    latestRow && !resumeRow
      ? nextEpisodeTarget(detail.seasons, latestRow.season, latestRow.episode)
      : null;

  const requestedSeasonValue = Number(params.get('season') ?? '');
  const requestedEpisodeValue = Number(params.get('episode') ?? '');
  const requestedSeason =
    Number.isInteger(requestedSeasonValue) &&
    requestedSeasonValue > 0 &&
    detail.seasons?.some((season) => season.seasonNumber === requestedSeasonValue)
      ? requestedSeasonValue
      : null;
  const requestedEpisode =
    Number.isInteger(requestedEpisodeValue) && requestedEpisodeValue > 0
      ? requestedEpisodeValue
      : null;

  const target =
    detail.mediaType === 'tv'
      ? requestedSeason !== null
        ? {
            season: requestedSeason,
            episode:
              requestedEpisode ?? (latestRow?.season === requestedSeason ? latestRow.episode : 1),
          }
        : resumeRow
          ? { season: resumeRow.season, episode: resumeRow.episode }
          : (nextAfterLatest ?? { season: firstSeason?.seasonNumber ?? 1, episode: 1 })
      : null;

  const seasonNumber = target?.season;
  const episodeNumber = target?.episode;
  const selectedSeason =
    detail.seasons?.find((season) => season.seasonNumber === seasonNumber) ?? firstSeason;

  // The hero's Play follows the latest unfinished episode, the episode after a
  // finished one, or the season and episode named in a Resume link. The drawer
  // needs the whole season so the viewer can move on without closing playback;
  // this shares the query cache with the episode list below.
  const seasonEpisodes = useSeasonEpisodes(
    detail.id,
    detail.mediaType === 'tv' ? (seasonNumber ?? null) : null,
    detail.mediaType === 'tv' && !detail.isSample,
  );

  const episodeProgress = useMemo(() => {
    const map = new Map<number, ProgressRow>();
    if (seasonNumber === undefined) return map;
    for (const row of progress.rows) {
      if (row.mediaType === 'tv' && row.tmdbId === detail.id && row.season === seasonNumber) {
        map.set(row.episode, row);
      }
    }
    return map;
  }, [progress.rows, detail.id, seasonNumber]);

  const series = useMemo<NativeSeries | null>(() => {
    if (detail.mediaType !== 'tv') return null;
    return buildNativeSeries({
      detail,
      episodes: seasonEpisodes.data ?? [],
      season: selectedSeason,
      progress: episodeProgress,
    });
  }, [detail, selectedSeason, seasonEpisodes.data, episodeProgress]);

  const matchingProgress = titleRows.find(
    (row) => row.season === (seasonNumber ?? 0) && row.episode === (episodeNumber ?? 0),
  );
  const startAtSeconds = matchingProgress
    ? resumeAt(matchingProgress, matchingProgress.durationSeconds)
    : 0;
  // Keep the label honest: if the saved point is in the intro or credits,
  // playback starts from the beginning, so the button says Play.
  const isResuming = startAtSeconds > 0;

  const playUrl = detail.isSample
    ? null
    : vidlinkEmbedUrl({
        tmdbId: detail.id,
        mediaType: detail.mediaType,
        season: seasonNumber,
        episode: episodeNumber,
        autoplay: true,
        startAtSeconds,
        query: detail.title,
        host: server,
      });

  const nativeRequest = useMemo<NativePlaybackRequest | null>(() => {
    if (detail.isSample) return null;
    const titles = [
      ...new Set(
        [detail.title, detail.originalTitle].filter((value): value is string =>
          Boolean(value?.trim()),
        ),
      ),
    ];
    return {
      tmdbId: detail.id,
      mediaType: detail.mediaType,
      ...(detail.mediaType === 'tv' ? { season: seasonNumber, episode: episodeNumber } : {}),
      seasonTitle: selectedSeason?.name,
      absoluteEpisode: absoluteEpisodeNumber(detail.seasons, seasonNumber ?? 1, episodeNumber ?? 1),
      titles,
      year: detail.year,
      imdbId: detail.imdbId,
      runtimeMinutes: detail.mediaType === 'movie' ? detail.runtime : null,
      startAtSeconds,
    };
  }, [detail, seasonNumber, episodeNumber, selectedSeason?.name, startAtSeconds]);

  const saveHistoryFor = (request: NativePlaybackRequest): void => {
    if (activeProfile === null || detail.isSample) return;
    void platform.db.history.add({
      profileId: activeProfile.id,
      mediaType: request.mediaType,
      tmdbId: request.tmdbId,
      season: request.season ?? 0,
      episode: request.episode ?? 0,
      sourceId: server,
    });
    // Opening the player is a strong enough signal to leave the planned
    // shelf. Finished and dropped titles are deliberately left alone.
    void library.startWatching().catch(() => undefined);
  };

  const saveHistory = (): void => {
    if (nativeRequest) saveHistoryFor(nativeRequest);
  };

  const share = (): void => {
    setShareBusy(true);
    void navigator.clipboard
      ?.writeText(window.location.href)
      .then(() => toastSuccess(strings.actions.linkCopied))
      .catch(() => toastError(strings.states.errorBody))
      .finally(() => setShareBusy(false));
  };

  const glass = 'border-0 bg-media-ink/10 text-media-ink hover:bg-media-ink/20';

  return (
    <header
      ref={posterTransition.stageRef}
      className="-mt-topbar bleed-page relative isolate overflow-hidden bg-media-deep text-media-ink"
    >
      <div aria-hidden="true" className="title-backdrop-settle absolute inset-0">
        {detail.backdropPath ? (
          <Artwork
            path={detail.backdropPath}
            alt=""
            size="w1280"
            srcSizes={['w780', 'w1280']}
            sizes="100vw"
            priority
            className="opacity-80"
          />
        ) : (
          <div className="h-full w-full bg-gradient-to-br from-media-art via-media-art-deep to-media-deep" />
        )}
        <div className="absolute inset-0 bg-gradient-to-r from-media-scrim-heavy via-media-scrim to-media-scrim-faint rtl:bg-gradient-to-l" />
        <div className="absolute inset-0 media-scrim-bottom" />
      </div>

      <div className="relative flex min-h-[clamp(500px,64vh,720px)] flex-col justify-end px-5 pb-10 pt-24 sm:px-6 sm:pb-12 md:px-8">
        <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-end sm:gap-6 lg:gap-9">
          <div
            ref={posterTransition.posterRef}
            className={`block w-[var(--layout-poster-sm)] shrink-0 overflow-hidden rounded-md border border-media-border bg-media-scrim shadow-[var(--media-shadow)] sm:w-[var(--layout-poster-lg)] lg:w-[var(--layout-poster-xl)] ${
              posterTransition.posterHidden ? 'opacity-0' : ''
            }`}
          >
            <div className="aspect-[2/3]">
              <Artwork
                path={detail.posterPath}
                alt=""
                size="w500"
                srcSizes={['w342', 'w500']}
                sizes="220px"
                priority
                fallback={
                  <span className="grid h-full place-items-center text-h1 text-media-ink-faint">
                    {initials(detail.title)}
                  </span>
                }
              />
            </div>
          </div>

          <div className="title-copy-enter min-w-0 max-w-reading-wide flex-1">
            <p className="flex flex-wrap items-center gap-2 text-caption font-medium text-media-ink-muted">
              <span>{detail.mediaType === 'tv' ? strings.title.tvShow : strings.title.movie}</span>
              {detail.isSample ? (
                <>
                  <span aria-hidden="true" className="text-media-ink-faint">
                    ·
                  </span>
                  <span className="text-media-ink-faint">{strings.home.sample}</span>
                </>
              ) : null}
            </p>
            <h1 className="mt-2.5 text-hero font-semibold text-media-ink">{detail.title}</h1>
            {detail.tagline ? (
              <p className="mt-3 max-w-[60ch] text-body italic text-media-ink-faint">
                {detail.tagline}
              </p>
            ) : null}

            <div className="mt-4">
              <DetailMeta detail={detail} />
            </div>

            {detail.genres.length > 0 ? (
              <ul className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-media-ink-muted">
                {detail.genres.slice(0, 5).map((genre, index) => (
                  <li key={genre.id} className="flex items-center gap-3">
                    {index > 0 ? (
                      <span aria-hidden="true" className="text-media-ink-faint">
                        ·
                      </span>
                    ) : null}
                    <Link
                      to={`/genre/${detail.mediaType}/${genre.id}`}
                      className="underline-offset-4 transition-colors hover:text-media-ink hover:underline"
                    >
                      {genre.name}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : null}

            {detail.collection ? (
              <Link
                to={`/collection/${detail.collection.id}`}
                className="mt-3 inline-flex text-caption font-medium text-media-ink-muted underline-offset-4 transition-colors hover:text-media-ink hover:underline"
              >
                {strings.collection.partOf.replace('{name}', detail.collection.name)}
              </Link>
            ) : null}

            <div className="mt-6 flex flex-wrap items-center gap-2.5">
              {playUrl ? (
                <PlayerButton
                  src={playUrl}
                  title={detail.title}
                  server={server}
                  ambient={detail.backdropPath}
                  native={nativeRequest}
                  series={series}
                  onStart={saveHistory}
                  onEpisodeStart={saveHistoryFor}
                  autoOpen={
                    detail.mediaType === 'movie' &&
                    params.get('play') === '1' &&
                    activeProfile !== null &&
                    !progress.isLoading
                  }
                  label={isResuming ? strings.actions.resume : strings.actions.play}
                  ariaLabel={`${isResuming ? strings.title.resumeOn : strings.title.playOn} ${serverLabel(settings.preferredServer)}`}
                  className="h-12 bg-media-ink px-7 text-body text-media-surface hover:bg-media-ink/90"
                />
              ) : null}
              <TrailerButton
                trailer={trailer}
                title={detail.title}
                className={`h-12 px-5 ${glass}`}
              />
              <LibraryStatusMenu item={detail} className={glass} />
              {!detail.isSample ? (
                <div className="flex items-center gap-1.5">
                  <IconButton
                    aria-label={strings.actions.like}
                    aria-pressed={rating.value === 1}
                    icon={
                      <ThumbsUp
                        size={17}
                        aria-hidden="true"
                        fill={rating.value === 1 ? 'currentColor' : 'none'}
                      />
                    }
                    onClick={() => void rating.set(1)}
                    disabled={rating.pending}
                    className={`size-12 ${glass}`}
                  />
                  <IconButton
                    aria-label={strings.actions.dislike}
                    aria-pressed={rating.value === -1}
                    icon={
                      <ThumbsDown
                        size={17}
                        aria-hidden="true"
                        fill={rating.value === -1 ? 'currentColor' : 'none'}
                      />
                    }
                    onClick={() => void rating.set(-1)}
                    disabled={rating.pending}
                    className={`size-12 ${glass}`}
                  />
                </div>
              ) : null}
              <IconButton
                aria-label={strings.actions.copyLink}
                loading={shareBusy}
                icon={<Link2 size={17} aria-hidden="true" />}
                onClick={share}
                className={`size-12 ${glass}`}
              />
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
