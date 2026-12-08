import { classifyOpenSubtitlesFailure } from './opensubtitles-response';
import {
  OPEN_SUBTITLES_BASE,
  buildOpenSubtitlesFeatureSearchUrl,
  buildOpenSubtitlesSearchUrl,
  isOpenSubtitlesDownloadUrl,
  subtitleFileMatchesEpisode,
} from './opensubtitles-request';
import { mergeRequestHeaders } from './request-headers';
import { SUBTITLE_LANGUAGE_PRIORITY, normalizeSubtitleLanguage } from './languages';
import type {
  OnlineSubtitleTrack,
  OpenSubtitlesAccountReason,
  OpenSubtitlesAccountResult,
  OpenSubtitlesStatus,
  OpenSubtitlesTrack,
  SubtitleDownload,
  SubtitleDownloadRequest,
  SubtitleProviderStatus,
  SubtitleSearchRequest,
  SubtitlesStatus,
  WyzieTrack,
} from './types';
import { WYZIE_BASE, buildWyzieSearchUrl, isWyzieDownloadUrl, wyzieDownloadUrl } from './wyzie';

/**
 * Shell-neutral subtitle proxy.
 *
 * The renderer asks the platform adapter for tracks; the adapter owns network
 * access because the shells reach these hosts differently (Electron main vs the
 * Android HTTP bridge). The sequencing and validation live here so both shells
 * return the same tracks and the same error codes.
 */

export type SubtitleFailureCode =
  | 'missing_subtitle_key'
  | 'missing_subtitle_account'
  | 'invalid_subtitle_account'
  | 'invalid_key'
  | 'rate_limited'
  | 'subtitle_quota_exceeded'
  | 'network'
  | 'not_found'
  | 'upstream'
  | 'unavailable'
  | 'invalid_input';

export interface CodedSubtitleError extends Error {
  code: SubtitleFailureCode;
  retryAfter?: number;
}

export interface SubtitleProviderCredential {
  /** Effective key: the stored value, or the build credential when absent. */
  key: string | null;
  /** True when the effective key came from the build, not the secret store. */
  builtin: boolean;
}

export interface SubtitleCredentials {
  openSubtitles: SubtitleProviderCredential & {
    account: { username: string; password: string } | null;
  };
  wyzie: SubtitleProviderCredential;
}

export interface SubtitleProxyOptions {
  fetch: typeof fetch;
  userAgent: string;
  /** Reads the secret store and resolves build credentials. */
  credentials: () => Promise<SubtitleCredentials>;
  /** The adapter turns this into its own error type (AppError, CmdError, …). */
  fail: (code: SubtitleFailureCode, message?: string, retryAfter?: number) => Error;
}

const REQUEST_TIMEOUT_MS = 12_000;
const DOWNLOAD_TIMEOUT_MS = 20_000;
const MAX_SUBTITLE_BYTES = 8 * 1024 * 1024;
const MAX_JSON_BYTES = 4 * 1024 * 1024;
const MAX_RESULTS_PER_PROVIDER = 10;
const FAILURE_CODES = new Set<string>([
  'missing_subtitle_key',
  'missing_subtitle_account',
  'invalid_subtitle_account',
  'invalid_key',
  'rate_limited',
  'subtitle_quota_exceeded',
  'network',
  'not_found',
  'upstream',
  'unavailable',
  'invalid_input',
]);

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

function cleanText(value: string, maxLength: number): string {
  return value
    .replace(/\p{Cc}/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

export function subtitleErrorCode(error: unknown): SubtitleFailureCode | null {
  if (typeof error !== 'object' || error === null || !('code' in error)) return null;
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' && FAILURE_CODES.has(code) ? (code as SubtitleFailureCode) : null;
}

function retryAfter(response: Response): number | undefined {
  const header = response.headers.get('retry-after');
  if (!header) return undefined;
  const seconds = Number(header);
  return Number.isFinite(seconds) && seconds >= 0 && seconds <= 300 ? seconds : undefined;
}

function parseFileId(value: unknown): number {
  const fileId = asNumber(value);
  if (fileId === null || !Number.isInteger(fileId) || fileId <= 0) {
    throw new Error('Invalid subtitle file');
  }
  return fileId;
}

function parseSearchRequest(raw: unknown): SubtitleSearchRequest {
  const record = asRecord(raw);
  if (!record) throw new Error('Invalid subtitle search');

  const mediaType =
    record.mediaType === 'tv' ? 'tv' : record.mediaType === 'movie' ? 'movie' : null;
  if (!mediaType) throw new Error('Invalid media type');

  const tmdbId = asNumber(record.tmdbId);
  if (tmdbId === null || !Number.isInteger(tmdbId) || tmdbId < 0 || tmdbId > 2_000_000_000) {
    throw new Error('Invalid TMDB id');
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
    throw new Error('A title or id is required');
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

function parseDownloadRequest(raw: unknown): SubtitleDownloadRequest {
  const record = asRecord(raw);
  if (!record) throw new Error('Invalid subtitle download');

  if (record.provider === 'opensubtitles') {
    return { provider: 'opensubtitles', fileId: parseFileId(record.fileId) };
  }
  if (record.provider === 'wyzie') {
    const url = asString(record.url);
    if (!url || !isWyzieDownloadUrl(url)) throw new Error('Invalid subtitle link');
    return { provider: 'wyzie', url };
  }
  throw new Error('Unknown subtitle provider');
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

function providerStatus(credential: SubtitleProviderCredential): SubtitleProviderStatus {
  return {
    configured: credential.key !== null,
    builtin: credential.key !== null && credential.builtin,
  };
}

export class SubtitleProxy {
  private readonly options: SubtitleProxyOptions;
  private cachedToken: {
    key: string;
    username: string;
    token: string;
    expiresAt: number;
  } | null = null;

  constructor(options: SubtitleProxyOptions) {
    this.options = options;
  }

  private error(
    code: SubtitleFailureCode,
    message?: string,
    retryAfterSeconds?: number,
  ): CodedSubtitleError {
    return this.options.fail(code, message, retryAfterSeconds) as CodedSubtitleError;
  }

  private async fetchWithTimeout(
    url: URL | string,
    headers: Record<string, string>,
    timeoutMs: number,
    init: RequestInit = {},
  ): Promise<Response> {
    const mergedHeaders = mergeRequestHeaders(
      { Accept: 'application/json', 'User-Agent': this.options.userAgent, ...headers },
      init.headers,
    );

    try {
      return await this.options.fetch(url, {
        ...init,
        headers: mergedHeaders,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw this.error('network', 'Could not reach the subtitle service');
    }
  }

  private async readResponseBytes(response: Response, maxBytes: number): Promise<Uint8Array> {
    const declaredLength = Number(response.headers.get('content-length'));
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      throw this.error('unavailable', 'The subtitle service response was too large');
    }

    const body = response.body;
    if (!body) {
      const buffer = new Uint8Array(await response.arrayBuffer());
      if (buffer.byteLength > maxBytes) {
        throw this.error('unavailable', 'The subtitle service response was too large');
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
          throw this.error('unavailable', 'The subtitle service response was too large');
        }
        chunks.push(value);
      }
    } catch (error) {
      await reader.cancel().catch(() => undefined);
      if (subtitleErrorCode(error) !== null) throw error;
      throw this.error('network', 'The subtitle service response was interrupted');
    }

    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return bytes;
  }

  private async readJson(response: Response): Promise<unknown> {
    const bytes = await this.readResponseBytes(response, MAX_JSON_BYTES);
    try {
      return JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      throw this.error('upstream', 'The subtitle service returned an invalid response');
    }
  }

  private async readErrorPayload(response: Response): Promise<unknown> {
    try {
      const contentType = response.headers.get('content-type') ?? '';
      if (!contentType.toLowerCase().includes('json')) return null;
      const bytes = await this.readResponseBytes(response.clone(), 256 * 1024);
      return JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      return null;
    }
  }

  private async mapStatus(response: Response, opensubtitles = false): Promise<CodedSubtitleError> {
    const status = response.status;

    if (opensubtitles) {
      const failure = classifyOpenSubtitlesFailure(status, await this.readErrorPayload(response));
      if (failure.kind === 'quota') {
        return this.error(
          'subtitle_quota_exceeded',
          'The OpenSubtitles download limit was reached',
          failure.retryAfter,
        );
      }
      if (failure.kind === 'invalid-token') return this.error('invalid_key');
      if (failure.kind === 'invalid-file') return this.error('not_found');
      if (failure.kind === 'rate-limited') {
        return this.error(
          'rate_limited',
          undefined,
          retryAfter(response) ?? failure.retryAfter ?? 30,
        );
      }
    }

    if (status === 401 || status === 403) return this.error('invalid_key');
    if (status === 404) return this.error('not_found');
    if (status === 429) return this.error('rate_limited', undefined, retryAfter(response) ?? 30);
    if (status >= 500) return this.error('upstream');
    return this.error('upstream');
  }

  private async apiRequestUrl(key: string, url: URL, init: RequestInit = {}): Promise<Response> {
    const response = await this.fetchWithTimeout(url, { 'Api-Key': key }, REQUEST_TIMEOUT_MS, init);
    if (!response.ok) throw await this.mapStatus(response, true);
    return response;
  }

  private async apiRequest(key: string, path: string, init: RequestInit = {}): Promise<Response> {
    return this.apiRequestUrl(key, new URL(`${OPEN_SUBTITLES_BASE}${path}`), init);
  }

  private collectOpenSubtitlesTracks(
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

  private async searchOpenSubtitlesLanguage(
    key: string,
    request: SubtitleSearchRequest,
    language: string,
  ): Promise<OpenSubtitlesTrack[]> {
    const response = await this.apiRequestUrl(key, buildOpenSubtitlesSearchUrl(request, language));
    const results = this.collectOpenSubtitlesTracks(await this.readJson(response), language);
    if (results.length > 0) return results;

    // Some shows only have subtitles on the show feature (older anime OVAs are
    // the common case), so an episode-scoped search finds nothing. Try the
    // direct feature id and keep the files that name the requested episode.
    if (request.mediaType !== 'tv' || request.episode === null) return results;
    const fallbackUrl = buildOpenSubtitlesFeatureSearchUrl(request, language);
    if (!fallbackUrl) return results;

    try {
      const fallbackResponse = await this.apiRequestUrl(key, fallbackUrl);
      return this.collectOpenSubtitlesTracks(
        await this.readJson(fallbackResponse),
        language,
        (track) =>
          subtitleFileMatchesEpisode(track.release ?? track.label, request.season, request.episode),
      );
    } catch {
      // The exact search succeeded with no matches; an optional follow-up must
      // not turn a missing episode into a provider failure.
      return results;
    }
  }

  private async searchWyzieLanguage(
    key: string,
    request: SubtitleSearchRequest,
    language: string,
  ): Promise<WyzieTrack[]> {
    const url = buildWyzieSearchUrl(request, language, key);
    if (!url) return [];

    const response = await this.fetchWithTimeout(url, {}, REQUEST_TIMEOUT_MS);
    // Wyzie uses 404 for "no subtitles found", not a provider failure.
    if (response.status === 404) return [];
    if (!response.ok) throw await this.mapStatus(response);
    const payload = await this.readJson(response);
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

  async status(): Promise<SubtitlesStatus> {
    try {
      const credentials = await this.options.credentials();
      const open: OpenSubtitlesStatus = {
        ...providerStatus(credentials.openSubtitles),
        account: credentials.openSubtitles.account !== null,
      };
      return { openSubtitles: open, wyzie: providerStatus(credentials.wyzie) };
    } catch {
      return {
        openSubtitles: { configured: false, builtin: false, account: false },
        wyzie: { configured: false, builtin: false },
      };
    }
  }

  async search(raw: SubtitleSearchRequest): Promise<OnlineSubtitleTrack[]> {
    let request: SubtitleSearchRequest;
    try {
      request = parseSearchRequest(raw);
    } catch {
      throw this.error('invalid_input', 'Invalid subtitle search');
    }

    const credentials = await this.options.credentials();
    const openReady =
      credentials.openSubtitles.key !== null && credentials.openSubtitles.account !== null;
    const openKey = openReady ? credentials.openSubtitles.key : null;
    const wyzieKey = credentials.wyzie.key;

    if (!openKey && !wyzieKey) {
      if (credentials.openSubtitles.key !== null && !credentials.openSubtitles.account) {
        throw this.error('missing_subtitle_account');
      }
      throw this.error('missing_subtitle_key');
    }

    const results: OnlineSubtitleTrack[] = [];
    const failures: unknown[] = [];

    for (const language of SUBTITLE_LANGUAGE_PRIORITY) {
      const searches: Promise<OnlineSubtitleTrack[]>[] = [];
      if (openKey) searches.push(this.searchOpenSubtitlesLanguage(openKey, request, language));
      if (wyzieKey) searches.push(this.searchWyzieLanguage(wyzieKey, request, language));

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

  private async fetchDownloadFile(
    link: string,
    isAllowed: (value: string) => boolean,
    headers: Record<string, string>,
    opensubtitles = false,
  ): Promise<Response> {
    let current = new URL(link);

    for (let step = 0; step < 5; step += 1) {
      if (!isAllowed(current.toString())) {
        throw this.error('upstream', 'The subtitle service returned an unsafe download link');
      }

      const response = await this.fetchWithTimeout(
        current,
        { ...headers, Accept: '*/*' },
        DOWNLOAD_TIMEOUT_MS,
        { redirect: 'manual' },
      );

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location)
          throw this.error('upstream', 'The subtitle service returned an invalid redirect');
        current = new URL(location, current);
        continue;
      }

      if (!response.ok) throw await this.mapStatus(response, opensubtitles);
      return response;
    }

    throw this.error('upstream', 'The subtitle service redirected too many times');
  }

  private async readSubtitleFile(
    response: Response,
    fallbackName: string,
  ): Promise<SubtitleDownload> {
    const bytes = await this.readResponseBytes(response, MAX_SUBTITLE_BYTES);
    if (bytes.byteLength === 0) {
      throw this.error('upstream', 'The subtitle service returned an empty file');
    }
    if (bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) {
      throw this.error(
        'upstream',
        'The subtitle service returned an archive instead of a subtitle file',
      );
    }

    return { fileName: fallbackName, bytes };
  }

  private async login(key: string, username: string, password: string): Promise<string> {
    const response = await this.fetchWithTimeout(
      `${OPEN_SUBTITLES_BASE}/login`,
      { 'Api-Key': key, 'Content-Type': 'application/json' },
      REQUEST_TIMEOUT_MS,
      { method: 'POST', body: JSON.stringify({ username, password }) },
    );

    if (response.status === 401) {
      throw this.error('invalid_subtitle_account');
    }
    if (response.status === 403) {
      throw this.error('invalid_key');
    }
    if (response.status === 429) {
      throw this.error('rate_limited', undefined, retryAfter(response) ?? 30);
    }
    if (!response.ok) throw await this.mapStatus(response);

    const payload = asRecord(await this.readJson(response));
    const payloadStatus = asNumber(payload?.status);
    if (payloadStatus === 401) throw this.error('invalid_subtitle_account');
    if (payloadStatus === 403) throw this.error('invalid_key');
    if (payloadStatus === 429) {
      throw this.error('rate_limited', undefined, retryAfter(response) ?? 30);
    }

    const token = asString(payload?.token);
    if (!token) throw this.error('invalid_subtitle_account');
    return token;
  }

  private async tokenForDownload(
    key: string,
    account: { username: string; password: string },
  ): Promise<string> {
    if (
      this.cachedToken &&
      this.cachedToken.key === key &&
      this.cachedToken.username === account.username &&
      this.cachedToken.expiresAt > Date.now()
    ) {
      return this.cachedToken.token;
    }

    const token = await this.login(key, account.username, account.password);
    // Tokens live for 24h; refresh well before that.
    this.cachedToken = {
      key,
      username: account.username,
      token,
      expiresAt: Date.now() + 12 * 60 * 60 * 1000,
    };
    return token;
  }

  private async downloadOpenSubtitlesFile(fileId: number): Promise<SubtitleDownload> {
    const credentials = await this.options.credentials();
    const key = credentials.openSubtitles.key;
    if (!key) throw this.error('missing_subtitle_key');
    const account = credentials.openSubtitles.account;
    if (!account) throw this.error('missing_subtitle_account');

    let token = await this.tokenForDownload(key, account);
    let anonymous = false;

    const requestDownload = (authToken: string | null): Promise<Response> => {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      return this.apiRequest(key, '/download', {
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
        if (subtitleErrorCode(error) !== 'invalid_key') throw error;
        // A cached token can expire while the app is open; refresh it once.
        this.cachedToken = null;
        token = await this.tokenForDownload(key, account);
        response = await requestDownload(token);
      }
    } catch (error) {
      if (subtitleErrorCode(error) !== 'subtitle_quota_exceeded') throw error;
      // The signed-in account used its daily allowance. The API key can still
      // carry a small anonymous allowance; try it before giving up.
      try {
        response = await requestDownload(null);
        anonymous = true;
      } catch {
        throw error;
      }
    }

    const payload = asRecord(await this.readJson(response));
    const link = asString(payload?.link);
    if (!link) throw this.error('upstream', 'OpenSubtitles did not return a download link');

    const fileHeaders: Record<string, string> = { 'Api-Key': key };
    if (!anonymous) fileHeaders.Authorization = `Bearer ${token}`;
    const fileResponse = await this.fetchDownloadFile(
      link,
      isOpenSubtitlesDownloadUrl,
      fileHeaders,
      true,
    );
    const fileName = cleanText(asString(payload?.file_name) ?? `subtitle-${fileId}.srt`, 200);
    return this.readSubtitleFile(fileResponse, fileName);
  }

  private async downloadWyzieFile(link: string): Promise<SubtitleDownload> {
    const url = wyzieDownloadUrl(link);
    if (!url) throw this.error('invalid_input', 'Invalid subtitle link');

    const fileResponse = await this.fetchDownloadFile(url.toString(), isWyzieDownloadUrl, {});
    return this.readSubtitleFile(fileResponse, 'wyzie-subtitle.srt');
  }

  async download(raw: SubtitleDownloadRequest): Promise<SubtitleDownload> {
    let request: SubtitleDownloadRequest;
    try {
      request = parseDownloadRequest(raw);
    } catch {
      throw this.error('invalid_input', 'Invalid subtitle download');
    }
    if (request.provider === 'opensubtitles') return this.downloadOpenSubtitlesFile(request.fileId);
    return this.downloadWyzieFile(request.url);
  }

  async validateAccount(username: string, password: string): Promise<OpenSubtitlesAccountResult> {
    if (typeof username !== 'string' || typeof password !== 'string') {
      return { ok: false, reason: 'invalid-account' };
    }
    const cleanUsername = username.trim();
    if (!cleanUsername || cleanUsername.length > 200 || !password || password.length > 400) {
      return { ok: false, reason: 'invalid-account' };
    }

    try {
      const credentials = await this.options.credentials();
      const key = credentials.openSubtitles.key;
      if (!key) return { ok: false, reason: 'missing-key' };
      const token = await this.login(key, cleanUsername, password);
      this.cachedToken = {
        key,
        username: cleanUsername,
        token,
        expiresAt: Date.now() + 12 * 60 * 60 * 1000,
      };
      return { ok: true };
    } catch (error) {
      const reason: OpenSubtitlesAccountReason =
        subtitleErrorCode(error) === 'invalid_subtitle_account'
          ? 'invalid-account'
          : subtitleErrorCode(error) === 'invalid_key'
            ? 'invalid-key'
            : subtitleErrorCode(error) === 'missing_subtitle_key'
              ? 'missing-key'
              : subtitleErrorCode(error) === 'rate_limited'
                ? 'rate-limited'
                : subtitleErrorCode(error) === 'network'
                  ? 'network'
                  : 'unknown';
      return { ok: false, reason };
    }
  }

  async validateWyzieKey(key: string): Promise<boolean> {
    if (typeof key !== 'string') return false;
    const trimmed = key.trim();
    if (!trimmed || trimmed.length > 200) return false;

    const url = new URL(`${WYZIE_BASE}/search`);
    url.searchParams.set('id', 'tt1375666');
    url.searchParams.set('language', 'en');
    url.searchParams.set('limit', '1');
    url.searchParams.set('key', trimmed);

    try {
      const response = await this.fetchWithTimeout(url, {}, REQUEST_TIMEOUT_MS);
      // 404 means the key authenticated but this sample title had no rows.
      return response.ok || response.status === 404;
    } catch {
      return false;
    }
  }
}
