import { buildLaneCandidates } from './lanes';
import { measureLadder } from './measure';
import { NATIVE_PROVIDERS, type NativeProvider } from './providers';
import { isAnimeSeries, playbackKind, playbackRequestKey, type PlaybackRequest } from './request';
import {
  selectLanes,
  type LaneCandidate,
  type LaneHistory,
  type LaneMeasurement,
} from './selection';
import type { NativeStream } from './types';

/**
 * One owner for the native playback attempt lifecycle.
 *
 * The session plans lanes from the selector (with measurements and history),
 * probes them in order, records what happened, and measures the stream that
 * wins. The dialog renders `PlaybackSessionState`; resolvers, the clock and the
 * lane memory are injected so tests can drive fakes.
 */

export interface LaneMemory {
  history(): Readonly<Record<string, LaneHistory>>;
  measurements(): Readonly<Record<string, LaneMeasurement>>;
  recordSuccess(key: string): void;
  recordFailure(key: string, at: number): void;
  recordMeasurement(key: string, measurement: LaneMeasurement): void;
}

export function createLaneMemory(): LaneMemory {
  const history = new Map<string, LaneHistory>();
  const measurements = new Map<string, LaneMeasurement>();

  return {
    history: () => Object.fromEntries(history),
    measurements: () => Object.fromEntries(measurements),
    recordSuccess(key: string): void {
      const current = history.get(key) ?? { successes: 0, failures: 0 };
      history.set(key, { ...current, successes: current.successes + 1 });
    },
    recordFailure(key: string, at: number): void {
      const current = history.get(key) ?? { successes: 0, failures: 0 };
      history.set(key, {
        ...current,
        failures: current.failures + 1,
        lastFailureAt: at,
      });
    },
    recordMeasurement(key: string, measurement: LaneMeasurement): void {
      measurements.set(key, measurement);
    },
  };
}

export interface Clock {
  now(): number;
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export const systemClock: Clock = {
  now: () => Date.now(),
  setTimeout: (callback, ms) => setTimeout(callback, ms),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout> | undefined),
};

export interface PlaybackPlanOptions {
  /** Height the user asked for; `0` means Auto. */
  targetHeight: number;
  /** Provider slot the user pinned first, or `null` for auto. */
  preferredProvider: string | null;
  /** Provider id → lane id the user pinned. */
  lanePreferences?: Readonly<Record<string, string>> | undefined;
}

export type PlaybackPhase = 'idle' | 'resolving' | 'playing' | 'fallback';

export interface PlaybackSessionState {
  phase: PlaybackPhase;
  /** Request currently being resolved. */
  request: PlaybackRequest | null;
  /** Request that produced `stream`; null while resolving or fallen back. */
  playingRequest: PlaybackRequest | null;
  stream: NativeStream | null;
  lane: LaneCandidate | null;
  fallbackReason: 'failed' | 'unsupported' | null;
}

export interface PlaybackSessionDeps {
  providers?: Readonly<Record<string, NativeProvider>> | undefined;
  setReferer?: ((server: string | null) => Promise<void>) | undefined;
  /** Pass `null` to disable measurement. */
  measure?:
    | ((
        stream: NativeStream,
        options: { signal: AbortSignal; targetHeight: number },
      ) => Promise<LaneMeasurement>)
    | null
    | undefined;
  clock?: Clock | undefined;
  memory?: LaneMemory | undefined;
  attemptTimeoutMs?: number | undefined;
  budgetMs?: number | undefined;
  measureTimeoutMs?: number | undefined;
  /** Delay before the lane probe runs; `0` measures immediately. */
  measureDelayMs?: number | undefined;
}

export interface PlanLanesInput extends PlaybackPlanOptions {
  request: PlaybackRequest;
  providers: Readonly<Record<string, NativeProvider>>;
  history: Readonly<Record<string, LaneHistory>>;
  measurements: Readonly<Record<string, LaneMeasurement>>;
  currentKey?: string | null | undefined;
  excludedLanes?: ReadonlySet<string> | undefined;
  now: number;
}

const ATTEMPT_TIMEOUT_MS = 6_000;
const PLAN_BUDGET_MS = 45_000;
const MEASURE_TIMEOUT_MS = 20_000;
/**
 * The lane probe downloads a few megabytes. It only ranks *future* attempts,
 * so let the first seconds of playback have the link to themselves.
 */
const MEASURE_DELAY_MS = 10_000;

/**
 * Ranks lanes, then interleaves providers breadth-first: every provider's best
 * lane gets a turn before any provider's second lane. A pinned provider moves
 * to the front, and a pinned lane moves to the front of its provider's group.
 */
export function planLanes(input: PlanLanesInput): readonly LaneCandidate[] {
  const kind = playbackKind(input.request);
  const all = buildLaneCandidates({ audio: 'original' }, input.providers);

  // An anime series only exists on the anime-first providers, so a general
  // provider is a wasted round trip. Anime films still search every server.
  const restricted = isAnimeSeries(input.request)
    ? all.filter((candidate) => candidate.preferredFor?.includes('anime'))
    : all;
  const candidates = restricted.length > 0 ? restricted : all;

  const ranked = selectLanes({
    mediaType: input.request.mediaType,
    kind,
    audio: 'original',
    targetHeight: input.targetHeight,
    candidates,
    measurements: input.measurements,
    history: input.history,
    currentKey: input.currentKey,
    now: input.now,
  }).ranked;

  const groups = new Map<string, LaneCandidate[]>();
  for (const entry of ranked) {
    const candidate = entry.candidate;
    if (input.excludedLanes?.has(candidate.key)) continue;
    const group = groups.get(candidate.provider);
    if (group) group.push(candidate);
    else groups.set(candidate.provider, [candidate]);
  }

  for (const group of groups.values()) {
    const provider = group[0]?.provider;
    const pinned = provider ? input.lanePreferences?.[provider] : undefined;
    if (!pinned) continue;
    const index = group.findIndex((candidate) => candidate.lane === pinned);
    if (index > 0) {
      const [entry] = group.splice(index, 1);
      if (entry) group.unshift(entry);
    }
  }

  const plan: LaneCandidate[] = [];
  const longest = Math.max(0, ...Array.from(groups.values(), (group) => group.length));
  for (let index = 0; index < longest; index += 1) {
    for (const group of groups.values()) {
      const candidate = group[index];
      if (candidate) plan.push(candidate);
    }
  }

  if (input.preferredProvider) {
    const index = plan.findIndex((candidate) => candidate.provider === input.preferredProvider);
    if (index > 0) {
      const [entry] = plan.splice(index, 1);
      if (entry) plan.unshift(entry);
    }
  }

  return plan;
}

function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) {
    void promise.catch(() => undefined);
    return Promise.reject(new Error('Aborted'));
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = (): void => reject(new Error('Aborted'));
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener('abort', onAbort);
        reject(error);
      },
    );
  });
}

export class PlaybackSession {
  private readonly providers: Readonly<Record<string, NativeProvider>>;
  private readonly setReferer: ((server: string | null) => Promise<void>) | undefined;
  private readonly measure:
    | ((
        stream: NativeStream,
        options: { signal: AbortSignal; targetHeight: number },
      ) => Promise<LaneMeasurement>)
    | null;
  private readonly clock: Clock;
  private readonly memory: LaneMemory;
  private readonly attemptTimeoutMs: number;
  private readonly budgetMs: number;
  private readonly measureTimeoutMs: number;
  private readonly measureDelayMs: number;

  private readonly listeners = new Set<() => void>();
  private readonly excluded = new Set<string>();
  private readonly measureControllers = new Set<AbortController>();
  private readonly measureDelayTimers = new Set<unknown>();
  private state: PlaybackSessionState = {
    phase: 'idle',
    request: null,
    playingRequest: null,
    stream: null,
    lane: null,
    fallbackReason: null,
  };
  private controller: AbortController | null = null;
  private generation = 0;
  private lastRequest: PlaybackRequest | null = null;
  private lastRequestKey: string | null = null;
  private lastReferer: string | null = null;
  private refererEpoch = 0;
  private currentLaneKey: string | null = null;
  private options: PlaybackPlanOptions = {
    targetHeight: 0,
    preferredProvider: null,
    lanePreferences: {},
  };

  constructor(deps: PlaybackSessionDeps = {}) {
    this.providers = deps.providers ?? NATIVE_PROVIDERS;
    this.setReferer = deps.setReferer;
    this.measure = deps.measure === null ? null : (deps.measure ?? measureLadder);
    this.clock = deps.clock ?? systemClock;
    this.memory = deps.memory ?? createLaneMemory();
    this.attemptTimeoutMs = deps.attemptTimeoutMs ?? ATTEMPT_TIMEOUT_MS;
    this.budgetMs = deps.budgetMs ?? PLAN_BUDGET_MS;
    this.measureTimeoutMs = deps.measureTimeoutMs ?? MEASURE_TIMEOUT_MS;
    this.measureDelayMs = deps.measureDelayMs ?? MEASURE_DELAY_MS;
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  readonly getSnapshot = (): PlaybackSessionState => this.state;

  /** Re-plans and resolves the request, updating state as it goes. */
  async play(request: PlaybackRequest, options: PlaybackPlanOptions): Promise<void> {
    this.abortActive();
    this.abortMeasurers();

    const key = playbackRequestKey(request);
    if (key !== this.lastRequestKey) this.excluded.clear();
    this.lastRequest = request;
    this.lastRequestKey = key;
    this.options = options;

    if (!this.setReferer) {
      this.fallback('unsupported');
      return;
    }

    const controller = new AbortController();
    this.controller = controller;
    this.generation += 1;
    const generation = this.generation;

    this.update({
      phase: 'resolving',
      request,
      playingRequest: null,
      stream: null,
      lane: null,
      fallbackReason: null,
    });

    const plan = planLanes({
      ...options,
      request,
      providers: this.providers,
      history: this.memory.history(),
      measurements: this.memory.measurements(),
      currentKey: this.currentLaneKey,
      excludedLanes: this.excluded,
      now: this.clock.now(),
    });

    const deadline = this.clock.now() + this.budgetMs;
    for (const candidate of plan) {
      if (controller.signal.aborted || generation !== this.generation) return;
      if (this.clock.now() >= deadline) break;

      const provider = this.providers[candidate.provider];
      if (!provider) continue;

      const attempt = new AbortController();
      const relay = (): void => attempt.abort();
      controller.signal.addEventListener('abort', relay, { once: true });
      if (controller.signal.aborted) attempt.abort();

      const remaining = Math.max(1_000, deadline - this.clock.now());
      const timer = this.clock.setTimeout(
        () => attempt.abort(),
        Math.min(this.attemptTimeoutMs, remaining),
      );

      try {
        await this.referer(provider.id);
        const stream = await abortable(
          provider.resolve({ ...request, lane: candidate.lane, signal: attempt.signal }),
          attempt.signal,
        );
        if (controller.signal.aborted || generation !== this.generation) return;

        this.currentLaneKey = candidate.key;
        this.memory.recordSuccess(candidate.key);
        this.update({
          phase: 'playing',
          request,
          playingRequest: request,
          stream,
          lane: candidate,
          fallbackReason: null,
        });
        this.startMeasurement(candidate, stream, options.targetHeight);
        return;
      } catch {
        if (controller.signal.aborted || generation !== this.generation) return;
        this.memory.recordFailure(candidate.key, this.clock.now());
      } finally {
        this.clock.clearTimeout(timer);
        controller.signal.removeEventListener('abort', relay);
      }
    }

    if (controller.signal.aborted || generation !== this.generation) return;
    this.fallback('failed');
    await this.clearReferer();
  }

  /** A resolved stream failed in the player; demote it and try the next lane. */
  reportFatal(): void {
    if (this.state.phase !== 'playing') return;
    const lane = this.state.lane;
    if (lane) {
      this.memory.recordFailure(lane.key, this.clock.now());
      this.excluded.add(lane.key);
    }
    this.abortMeasurers();

    const request = this.lastRequest;
    if (request) {
      void this.play(request, this.options);
      return;
    }
    this.fallback('failed');
  }

  /** Clears lanes excluded by fatal errors so the next play retries them. */
  clearExclusions(): void {
    this.excluded.clear();
  }

  cancel(): void {
    this.abortActive();
    this.generation += 1;
    this.refererEpoch += 1;
    this.abortMeasurers();
    this.update({
      phase: 'idle',
      request: null,
      playingRequest: null,
      stream: null,
      lane: null,
      fallbackReason: null,
    });
    void this.clearReferer();
  }

  private abortActive(): void {
    this.controller?.abort();
    this.controller = null;
  }

  private abortMeasurers(): void {
    for (const timer of this.measureDelayTimers) this.clock.clearTimeout(timer);
    this.measureDelayTimers.clear();
    for (const controller of this.measureControllers) controller.abort();
    this.measureControllers.clear();
  }

  private update(patch: Partial<PlaybackSessionState>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of [...this.listeners]) listener();
  }

  private fallback(reason: 'failed' | 'unsupported'): void {
    this.update({
      phase: 'fallback',
      request: this.lastRequest,
      playingRequest: null,
      stream: null,
      lane: null,
      fallbackReason: reason,
    });
  }

  private async referer(server: string): Promise<void> {
    if (!this.setReferer || this.lastReferer === server) return;
    const epoch = this.refererEpoch;
    await this.setReferer(server);
    if (epoch !== this.refererEpoch) {
      // The session was cancelled while the call was in flight. Make sure the
      // provider override does not outlive the player.
      try {
        await this.setReferer(null);
      } catch {
        // Best effort; the next resolve sets its own referer.
      }
      return;
    }
    this.lastReferer = server;
  }

  private async clearReferer(): Promise<void> {
    if (!this.setReferer) return;
    this.lastReferer = null;
    try {
      await this.setReferer(null);
    } catch {
      // Best effort: the next resolve sets its own referer.
    }
  }

  private startMeasurement(
    candidate: LaneCandidate,
    stream: NativeStream,
    targetHeight: number,
  ): void {
    if (!this.measure) return;
    if (stream.format === 'dash' || stream.format === 'file') return;

    const controller = new AbortController();
    this.measureControllers.add(controller);

    const run = (): void => {
      if (controller.signal.aborted) return;
      const timer = this.clock.setTimeout(() => controller.abort(), this.measureTimeoutMs);

      void this.measure!(stream, { signal: controller.signal, targetHeight })
        .then((measurement) => {
          this.memory.recordMeasurement(candidate.key, measurement);
        })
        .catch(() => undefined)
        .finally(() => {
          this.clock.clearTimeout(timer);
          this.measureControllers.delete(controller);
        });
    };

    if (this.measureDelayMs <= 0) {
      run();
      return;
    }

    const delay = this.clock.setTimeout(() => {
      this.measureDelayTimers.delete(delay);
      run();
    }, this.measureDelayMs);
    this.measureDelayTimers.add(delay);
  }
}
