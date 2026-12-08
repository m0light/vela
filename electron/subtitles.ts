import { app } from 'electron';
import { CmdError, errors } from './errors';
import { builtinOpenSubtitlesApiKey, builtinWyzieApiKey } from './env';
import { log } from './log';
import { readSecret } from './secrets';
import type {
  OnlineSubtitleTrack,
  OpenSubtitlesAccountResult,
  OpenSubtitlesStatus,
  OpenSubtitlesTrack,
  SubtitleDownload,
  SubtitleDownloadRequest,
  SubtitleProviderStatus,
  SubtitleSearchRequest,
  SubtitlesStatus,
  WyzieTrack,
} from '../src/lib/subtitles/types';
import {
  OPEN_SUBTITLES_BASE,
  buildOpenSubtitlesFeatureSearchUrl,
  buildOpenSubtitlesSearchUrl,
  isOpenSubtitlesDownloadUrl,
  subtitleFileMatchesEpisode,
} from '../src/lib/subtitles/opensubtitles-request';
import { classifyOpenSubtitlesFailure } from '../src/lib/subtitles/opensubtitles-response';
import {
  WYZIE_BASE,
  buildWyzieSearchUrl,
  isWyzieDownloadUrl,
  wyzieDownloadUrl,
} from '../src/lib/subtitles/wyzie';
import {
  SUBTITLE_LANGUAGE_PRIORITY,
  normalizeSubtitleLanguage,
} from '../src/lib/subtitles/languages';
import { mergeRequestHeaders } from '../src/lib/subtitles/request-headers';

/**
 * Online subtitle proxy for OpenSubtitles and Wyzie. Keys and download URLs are
 * handled here because the providers either hide credentials or do not send
 * CORS headers for subtitle files. Every input is validated again on this side.
 */

const REQUEST_TIMEOUT_MS = 12_000;
const DOWNLOAD_TIMEOUT_MS = 20_000;
const MAX_SUBTITLE_BYTES = 8 * 1024 * 1024;
const MAX_JSON_BYTES = 4 * 1024 * 1024;
const MAX_RESULTS_PER_PROVIDER = 10;

type JsonRecord = Record<string, unknown>;

function asRecord(value: unknown): JsonRecord | null {
  return typeof value === 'object' && value !== null ? (value as JsonRecord) : null;
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function asNumber(value: unknown): number | null {
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) ? number : null;
}

function userAgent(): string {
  return `Vela v${app.getVersion()}`;
}

function cleanText(value: string, maxLength: number): string {
  return value
    .replace(/\p{Cc}/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

function storedSecret(key: 'OpenSubtitlesApiKey' | 'WyzieApiKey'): string | null {
  try {
    const value = readSecret(key);
    return value?.trim() || null;
  } catch {
    return null;
  }
}

function resolveOpenSubtitlesKey(): string {
  const stored = storedSecret('OpenSubtitlesApiKey');
  if (stored) return stored;
  if (builtinOpenSubtitlesApiKey) return builtinOpenSubtitlesApiKey;
  throw errors.missingSubtitleKey();
}

function readAccount(): { username: string; password: string } | null {
  try {
    const username = readSecret('OpenSubtitlesUsername')?.trim() ?? '';
    const password = readSecret('OpenSubtitlesPassword') ?? '';
    return username && password ? { username, password } : null;
  } catch {
    return null;
  }
}

function openSubtitlesStatus(): OpenSubtitlesStatus {
  const stored = storedSecret('OpenSubtitlesApiKey');
  return {
    configured: Boolean(stored || builtinOpenSubtitlesApiKey),
    builtin: !stored && Boolean(builtinOpenSubtitlesApiKey),
    account: readAccount() !== null,
  };
}

function wyzieStatus(): SubtitleProviderStatus {
  const stored = storedSecret('WyzieApiKey');
  return {
    configured: Boolean(stored || builtinWyzieApiKey),
    builtin: !stored && Boolean(builtinWyzieApiKey),
  };
}

export function subtitlesStatus(): SubtitlesStatus {
  return { openSubtitles: openSubtitlesStatus(), wyzie: wyzieStatus() };
}

function retryAfter(response: Response): number | undefined {
  const header = response.headers.get('retry-after');
  if (!header) return undefined;
  const seconds = Number(header);
  return Number.isFinite(seconds) && seconds >= 0 && seconds <= 300 ? seconds : undefined;
}

/**
 * Reads a small JSON error body without consuming the original response. Used
 * only for failed requests, where OpenSubtitles puts the real reason in the
 * body (`406 Not Acceptable` covers quota, bad tokens and unknown files).
 */
async function readErrorPayload(response: Response): Promise<unknown> {
  try {
    const contentType = response.headers.get('content-type') ?? '';
    if (!contentType.toLowerCase().includes('json')) return null;
    const bytes = await readResponseBytes(response.clone(), 256 * 1024);
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

async function mapStatus(response: Response, opensubtitles = false): Promise<CmdError> {
  const status = response.status;

  if (opensubtitles) {
    const failure = classifyOpenSubtitlesFailure(status, await readErrorPayload(response));
    if (failure.kind === 'quota') {
      log.warn('OpenSubtitles download quota reached');
      return errors.subtitleQuota(failure.retryAfter);
    }
    if (failure.kind === 'invalid-token') return errors.invalidKey();
    if (failure.kind === 'invalid-file') {
      return errors.notFound();
    }
    if (failure.kind === 'rate-limited') {
      return errors.rateLimited(retryAfter(response) ?? failure.retryAfter ?? 30);
    }
  }

  if (status === 401 || status === 403) return errors.invalidKey();
  if (status === 404) return errors.notFound();
  if (status === 429) return errors.rateLimited(retryAfter(response) ?? 30);
  if (status >= 500) return errors.upstream();
  return errors.server();
}

async function fetchWithTimeout(
  url: URL | string,
  headers: Record<string, string>,
  timeoutMs: number,
  init: RequestInit = {},
): Promise<Response> {
  // `init.headers` is used by calls that need authorization (OpenSubtitles
  // /download). Spreading `init` used to overwrite the merged headers and drop
  // them, which made every download look like an upstream failure.
  const mergedHeaders = mergeRequestHeaders(
    { Accept: 'application/json', 'User-Agent': userAgent(), ...headers },
    init.headers,
  );

  try {
    return await fetch(url, {
      ...init,
      headers: mergedHeaders,
      // The signal also aborts a slow response body, not just the headers.
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw errors.network('Could not reach the subtitle service');
  }
}

async function apiRequestUrl(key: string, url: URL, init: RequestInit = {}): Promise<Response> {
  const response = await fetchWithTimeout(url, { 'Api-Key': key }, REQUEST_TIMEOUT_MS, init);
  if (!response.ok) throw await mapStatus(response, true);
  return response;
}

async function apiRequest(key: string, path: string, init: RequestInit = {}): Promise<Response> {
  return apiRequestUrl(key, new URL(`${OPEN_SUBTITLES_BASE}${path}`), init);
}

async function readResponseBytes(response: Response, maxBytes: number): Promise<Uint8Array> {
  const declaredLength = Number(response.headers.get('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    throw errors.unavailable('The subtitle service response was too large');
  }

  const body = response.body;
  if (!body) {
    const buffer = new Uint8Array(await response.arrayBuffer());
    if (buffer.byteLength > maxBytes) {
      throw errors.unavailable('The subtitle service response was too large');
    }
    return buffer;
  }

  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        throw errors.unavailable('The subtitle service response was too large');
      }
      chunks.push(value);
    }
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    if (error instanceof CmdError) throw error;
    throw errors.network('The subtitle service response was interrupted');
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

async function readJson(response: Response): Promise<unknown> {
  const bytes = await readResponseBytes(response, MAX_JSON_BYTES);
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw errors.upstream('The subtitle service returned an invalid response');
  }
}

function parseSearchRequest(raw: unknown): SubtitleSearchRequest {
  const record = asRecord(raw);
  if (!record) throw errors.invalidInput('Invalid subtitle search');

  const mediaType =
    record.mediaType === 'tv' ? 'tv' : record.mediaType === 'movie' ? 'movie' : null;
  if (!mediaType) throw errors.invalidInput('Invalid media type');

  const tmdbId = asNumber(record.tmdbId);
  if (tmdbId === null || !Number.isInteger(tmdbId) || tmdbId < 0 || tmdbId > 2_000_000_000) {
    throw errors.invalidInput('Invalid TMDB id');
  }

  const imdbId =
    typeof record.imdbId === 'string' && /^tt\d{5,10}$/i.test(record.imdbId.trim())
      ? record.imdbId.trim().toLowerCase()
      : null;

  const titles = Array.isArray(record.titles)
    ? record.titles
        .filter((title): title is string => typeof title === 'string')
        .map((title) => cleanText(title, 200))
        .filter(Boolean)
        .slice(0, 3)
    : [];

  const year =
    typeof record.year === 'string' || typeof record.year === 'number'
      ? cleanText(String(record.year), 10) || null
      : null;

  const integer = (value: unknown): number | null => {
    if (value === null || value === undefined) return null;
    const number = asNumber(value);
    return number !== null && Number.isInteger(number) && number > 0 && number < 100_000
      ? number
      : null;
  };

  if (tmdbId === 0 && !imdbId && titles.length === 0) {
    throw errors.invalidInput('A title or id is required');
  }

  return {
    tmdbId,
    imdbId,
    mediaType,
    titles,
    year,
    season: mediaType === 'tv' ? integer(record.season) : null,
    episode: mediaType === 'tv' ? integer(record.episode) : null,
  };
}

function parseFileId(value: unknown): number {
  const fileId = asNumber(value);
  if (fileId === null || !Number.isInteger(fileId) || fileId <= 0) {
    throw errors.invalidInput('Invalid subtitle file');
  }
  return fileId;
}

function parseDownloadRequest(raw: unknown): SubtitleDownloadRequest {
  const record = asRecord(raw);
  if (!record) throw errors.invalidInput('Invalid subtitle download');

  if (record.provider === 'opensubtitles') {
    return { provider: 'opensubtitles', fileId: parseFileId(record.fileId) };
  }
  if (record.provider === 'wyzie') {
    const url = asString(record.url);
    if (!url || !isWyzieDownloadUrl(url)) throw errors.invalidInput('Invalid subtitle link');
    return { provider: 'wyzie', url };
  }
  throw errors.invalidInput('Unknown subtitle provider');
}

function mapOpenSubtitlesTrack(raw: unknown, language: string): OpenSubtitlesTrack | null {
  const item = asRecord(raw);
  const attributes = asRecord(item?.attributes);
  if (!attributes) return null;

  const files = Array.isArray(attributes.files) ? attributes.files : [];
  const firstFile = asRecord(files[0]);
  const fileId = asNumber(firstFile?.file_id);
  if (fileId === null || !Number.isInteger(fileId) || fileId <= 0) return null;

  const returnedLanguage = normalizeSubtitleLanguage(asString(attributes.language)) || language;
  if (returnedLanguage !== 'ar' && returnedLanguage !== 'en') return null;

  const release = asString(attributes.release);
  const fileName = asString(firstFile?.file_name);
  const label = cleanText(release ?? fileName ?? `OpenSubtitles #${fileId}`, 220);

  return {
    provider: 'opensubtitles',
    fileId,
    language: returnedLanguage,
    label,
    release,
    hearingImpaired: attributes.hearing_impaired === true,
    downloadCount: Math.max(0, Math.round(asNumber(attributes.download_count) ?? 0)),
    format: asString(attributes.format),
  };
}

function collectOpenSubtitlesTracks(
  payload: unknown,
  language: string,
  accept?: (track: OpenSubtitlesTrack) => boolean,
): OpenSubtitlesTrack[] {
  const record = asRecord(payload);
  const data = Array.isArray(record?.data) ? record.data : [];
  const results: OpenSubtitlesTrack[] = [];
  const seen = new Set<number>();

  for (const item of data) {
    if (results.length >= MAX_RESULTS_PER_PROVIDER) break;
    const track = mapOpenSubtitlesTrack(item, language);
    if (!track || seen.has(track.fileId)) continue;
    if (accept && !accept(track)) continue;
    seen.add(track.fileId);
    results.push(track);
  }
  return results;
}

async function searchOpenSubtitlesLanguage(
  key: string,
  request: SubtitleSearchRequest,
  language: string,
): Promise<OpenSubtitlesTrack[]> {
  const response = await apiRequestUrl(key, buildOpenSubtitlesSearchUrl(request, language));
  const results = collectOpenSubtitlesTracks(await readJson(response), language);
  if (results.length > 0) return results;

  // Some shows only have subtitles on the show feature (older anime OVAs are
  // the common case), so an episode-scoped search finds nothing. Try the
  // direct feature id and keep the files that name the requested episode.
  if (request.mediaType !== 'tv' || request.episode === null) return results;
  const fallbackUrl = buildOpenSubtitlesFeatureSearchUrl(request, language);
  if (!fallbackUrl) return results;

  try {
    const fallbackResponse = await apiRequestUrl(key, fallbackUrl);
    return collectOpenSubtitlesTracks(await readJson(fallbackResponse), language, (track) =>
      subtitleFileMatchesEpisode(track.release ?? track.label, request.season, request.episode),
    );
  } catch {
    // The exact search succeeded with no matches; an optional follow-up must
    // not turn a missing episode into a provider failure.
    return results;
  }
}

function mapWyzieTrack(raw: unknown, language: string): WyzieTrack | null {
  const item = asRecord(raw);
  const url = asString(item?.url);
  if (!url || !isWyzieDownloadUrl(url)) return null;

  const returnedLanguage = normalizeSubtitleLanguage(asString(item?.language)) || language;
  if (returnedLanguage !== 'ar' && returnedLanguage !== 'en') return null;

  const release = asString(item?.release);
  const fileName = asString(item?.fileName);
  const display = asString(item?.display);
  const label = cleanText(release ?? fileName ?? display ?? 'Wyzie subtitle', 220);

  return {
    provider: 'wyzie',
    url,
    language: returnedLanguage,
    label,
    release,
    hearingImpaired: item?.isHearingImpaired === true,
    downloadCount: Math.max(0, Math.round(asNumber(item?.downloadCount) ?? 0)),
    format: asString(item?.format),
  };
}

async function searchWyzieLanguage(
  key: string,
  request: SubtitleSearchRequest,
  language: string,
): Promise<WyzieTrack[]> {
  const url = buildWyzieSearchUrl(request, language, key);
  if (!url) return [];

  const response = await fetchWithTimeout(url, {}, REQUEST_TIMEOUT_MS);
  // Wyzie uses 404 for "no subtitles found", not a provider failure.
  if (response.status === 404) return [];
  if (!response.ok) throw await mapStatus(response);
  const payload = await readJson(response);
  const rows = Array.isArray(payload) ? payload : [];
  const results: WyzieTrack[] = [];
  const seen = new Set<string>();

  for (const row of rows) {
    if (results.length >= MAX_RESULTS_PER_PROVIDER) break;
    const track = mapWyzieTrack(row, language);
    if (!track || seen.has(track.url)) continue;
    seen.add(track.url);
    results.push(track);
  }
  return results;
}

/**
 * Searches both online providers Arabic first and English second. A provider
 * failure never discards results from the other provider.
 */
export async function searchSubtitles(raw: unknown): Promise<OnlineSubtitleTrack[]> {
  const request = parseSearchRequest(raw);
  const openStatus = openSubtitlesStatus();
  const wyzieProvider = wyzieStatus();
  const openKey = openStatus.account
    ? (storedSecret('OpenSubtitlesApiKey') ?? (builtinOpenSubtitlesApiKey || null))
    : null;
  const wyzieKey = wyzieProvider.configured
    ? (storedSecret('WyzieApiKey') ?? (builtinWyzieApiKey || null))
    : null;

  if (!openKey && !wyzieKey) {
    if (openStatus.configured && !openStatus.account) throw errors.missingSubtitleAccount();
    throw errors.missingSubtitleKey();
  }

  const results: OnlineSubtitleTrack[] = [];
  const failures: unknown[] = [];

  for (const language of SUBTITLE_LANGUAGE_PRIORITY) {
    const searches: Promise<OnlineSubtitleTrack[]>[] = [];
    if (openKey) searches.push(searchOpenSubtitlesLanguage(openKey, request, language));
    if (wyzieKey) searches.push(searchWyzieLanguage(wyzieKey, request, language));

    const settled = await Promise.allSettled(searches);
    for (const result of settled) {
      if (result.status === 'fulfilled') {
        results.push(...result.value);
      } else {
        failures.push(result.reason);
      }
    }
  }

  if (results.length === 0 && failures.length) throw failures[0];
  return results;
}

async function fetchDownloadFile(
  link: string,
  isAllowed: (value: string) => boolean,
  headers: Record<string, string>,
  opensubtitles = false,
): Promise<Response> {
  let current = new URL(link);

  for (let step = 0; step < 5; step += 1) {
    if (!isAllowed(current.toString())) {
      throw errors.upstream('The subtitle service returned an unsafe download link');
    }

    const response = await fetchWithTimeout(
      current,
      { ...headers, Accept: '*/*' },
      DOWNLOAD_TIMEOUT_MS,
      {
        redirect: 'manual',
      },
    );

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) throw errors.upstream('The subtitle service returned an invalid redirect');
      current = new URL(location, current);
      continue;
    }

    if (!response.ok) throw await mapStatus(response, opensubtitles);
    return response;
  }

  throw errors.upstream('The subtitle service redirected too many times');
}

async function readSubtitleFile(
  response: Response,
  fallbackName: string,
): Promise<SubtitleDownload> {
  const bytes = await readResponseBytes(response, MAX_SUBTITLE_BYTES);
  if (bytes.byteLength === 0) throw errors.upstream('The subtitle service returned an empty file');
  if (bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) {
    throw errors.upstream('The subtitle service returned an archive instead of a subtitle file');
  }

  return { fileName: fallbackName, bytes };
}

async function login(key: string, username: string, password: string): Promise<string> {
  const response = await fetchWithTimeout(
    `${OPEN_SUBTITLES_BASE}/login`,
    { 'Api-Key': key, 'Content-Type': 'application/json' },
    REQUEST_TIMEOUT_MS,
    { method: 'POST', body: JSON.stringify({ username, password }) },
  );

  if (response.status === 401) {
    log.warn('OpenSubtitles login rejected credentials', response.status);
    throw errors.invalidSubtitleAccount();
  }
  if (response.status === 403) {
    log.warn('OpenSubtitles login rejected the API key', response.status);
    throw errors.invalidKey();
  }
  if (response.status === 429) {
    throw errors.rateLimited(retryAfter(response) ?? 30);
  }
  if (!response.ok) throw await mapStatus(response);

  const payload = asRecord(await readJson(response));
  const payloadStatus = asNumber(payload?.status);
  if (payloadStatus === 401) throw errors.invalidSubtitleAccount();
  if (payloadStatus === 403) throw errors.invalidKey();
  if (payloadStatus === 429) throw errors.rateLimited(retryAfter(response) ?? 30);

  const token = asString(payload?.token);
  if (!token) throw errors.invalidSubtitleAccount();
  return token;
}

interface CachedOpenSubtitlesToken {
  key: string;
  username: string;
  token: string;
  expiresAt: number;
}

let cachedToken: CachedOpenSubtitlesToken | null = null;

function rememberToken(key: string, username: string, token: string): void {
  // Tokens live for 24h; refresh well before that.
  cachedToken = { key, username, token, expiresAt: Date.now() + 12 * 60 * 60 * 1000 };
}

async function tokenForDownload(key: string): Promise<string> {
  const account = readAccount();
  if (!account) throw errors.missingSubtitleAccount();

  if (
    cachedToken &&
    cachedToken.key === key &&
    cachedToken.username === account.username &&
    cachedToken.expiresAt > Date.now()
  ) {
    return cachedToken.token;
  }

  const token = await login(key, account.username, account.password);
  rememberToken(key, account.username, token);
  return token;
}

async function downloadOpenSubtitlesFile(fileId: number): Promise<SubtitleDownload> {
  const key = resolveOpenSubtitlesKey();
  let token = await tokenForDownload(key);
  let anonymous = false;

  const requestDownload = (authToken: string | null): Promise<Response> => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) headers.Authorization = `Bearer ${authToken}`;
    return apiRequest(key, '/download', {
      method: 'POST',
      headers,
      body: JSON.stringify({ file_id: fileId, sub_format: 'srt', force_download: true }),
    });
  };

  let response: Response;
  try {
    try {
      response = await requestDownload(token);
    } catch (error) {
      if (!(error instanceof CmdError) || error.code !== 'invalid_key') throw error;
      // A cached token can expire while the app is open; refresh it once.
      cachedToken = null;
      token = await tokenForDownload(key);
      response = await requestDownload(token);
    }
  } catch (error) {
    if (!(error instanceof CmdError) || error.code !== 'subtitle_quota_exceeded') throw error;
    // The signed-in account used its daily allowance. The API key can still
    // carry a small anonymous allowance; try it before giving up.
    try {
      response = await requestDownload(null);
      anonymous = true;
    } catch {
      throw error;
    }
  }

  const payload = asRecord(await readJson(response));
  const link = asString(payload?.link);
  if (!link) throw errors.upstream('OpenSubtitles did not return a download link');

  const fileHeaders: Record<string, string> = { 'Api-Key': key };
  if (!anonymous) fileHeaders.Authorization = `Bearer ${token}`;
  const fileResponse = await fetchDownloadFile(link, isOpenSubtitlesDownloadUrl, fileHeaders, true);
  const fileName = cleanText(asString(payload?.file_name) ?? `subtitle-${fileId}.srt`, 200);
  return readSubtitleFile(fileResponse, fileName);
}

async function downloadWyzieFile(link: string): Promise<SubtitleDownload> {
  const url = wyzieDownloadUrl(link);
  if (!url) throw errors.invalidInput('Invalid subtitle link');

  const fileResponse = await fetchDownloadFile(url.toString(), isWyzieDownloadUrl, {});
  return readSubtitleFile(fileResponse, 'wyzie-subtitle.srt');
}

export async function downloadSubtitle(raw: unknown): Promise<SubtitleDownload> {
  const request = parseDownloadRequest(raw);
  if (request.provider === 'opensubtitles') return downloadOpenSubtitlesFile(request.fileId);
  return downloadWyzieFile(request.url);
}

/** Signs in with the supplied credentials without storing them. */
export async function testOpenSubtitlesAccount(
  username: unknown,
  password: unknown,
): Promise<OpenSubtitlesAccountResult> {
  if (typeof username !== 'string' || typeof password !== 'string') {
    return { ok: false, reason: 'invalid-account' };
  }
  const cleanUsername = username.trim();
  if (!cleanUsername || cleanUsername.length > 200 || !password || password.length > 400) {
    return { ok: false, reason: 'invalid-account' };
  }

  try {
    const key = resolveOpenSubtitlesKey();
    const token = await login(key, cleanUsername, password);
    rememberToken(key, cleanUsername, token);
    return { ok: true };
  } catch (error) {
    if (error instanceof CmdError) {
      switch (error.code) {
        case 'invalid_subtitle_account':
          return { ok: false, reason: 'invalid-account' };
        case 'invalid_key':
          return { ok: false, reason: 'invalid-key' };
        case 'missing_subtitle_key':
          return { ok: false, reason: 'missing-key' };
        case 'rate_limited':
          return { ok: false, reason: 'rate-limited' };
        case 'network':
          return { ok: false, reason: 'network' };
        default:
          return { ok: false, reason: 'unknown' };
      }
    }
    return { ok: false, reason: 'unknown' };
  }
}

/** Validates a Wyzie key with a tiny search; Wyzie returns 403 for a bad key. */
export async function testWyzieKey(key: unknown): Promise<boolean> {
  if (typeof key !== 'string') return false;
  const trimmed = key.trim();
  if (!trimmed || trimmed.length > 200) return false;

  const url = new URL(`${WYZIE_BASE}/search`);
  url.searchParams.set('id', 'tt1375666');
  url.searchParams.set('language', 'en');
  url.searchParams.set('limit', '1');
  url.searchParams.set('key', trimmed);

  try {
    const response = await fetchWithTimeout(url, {}, REQUEST_TIMEOUT_MS);
    // 404 means the key authenticated but this sample title had no rows.
    return response.ok || response.status === 404;
  } catch {
    return false;
  }
}
