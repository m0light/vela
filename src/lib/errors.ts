import type { AppErrorCode } from './strings';
import { strings } from './strings';

export type { AppErrorCode };

/**
 * Every failure the UI can surface is normalised into an AppError with a stable
 * code. UI copy is derived from the code, never from raw error messages.
 */
export class AppError extends Error {
  readonly code: AppErrorCode;
  readonly retryAfter?: number;

  constructor(code: AppErrorCode, message?: string, retryAfter?: number) {
    super(message ?? strings.errors[code]);
    this.name = 'AppError';
    this.code = code;
    if (retryAfter !== undefined) this.retryAfter = retryAfter;
  }
}

const CODES = new Set<string>(Object.keys(strings.errors));

export function isAppError(value: unknown): value is AppError {
  return value instanceof AppError;
}

interface CmdErrorShape {
  code?: unknown;
  message?: unknown;
  retryAfter?: unknown;
  retry_after?: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function toRetryAfter(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return value;
  if (typeof value === 'string') {
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed >= 0) return parsed;
  }
  return undefined;
}

/**
 * Normalises anything thrown by the privileged IPC layer (or a fetch call)
 * into an AppError. Unknown shapes never leak internal messages to the UI.
 */
export function normalizeCmdError(error: unknown): AppError {
  if (isAppError(error)) return error;

  if (isRecord(error)) {
    const shape = error as CmdErrorShape;
    const code = typeof shape.code === 'string' && CODES.has(shape.code) ? shape.code : 'unknown';
    const message =
      typeof shape.message === 'string' && shape.message.trim() ? shape.message : undefined;
    const retryAfter = toRetryAfter(shape.retryAfter ?? shape.retry_after);
    const normalised = new AppError(code as AppErrorCode, message, retryAfter);
    if (error instanceof Error) normalised.cause = error;
    return normalised;
  }

  if (typeof error === 'string') {
    // The IPC layer may serialise the error as a JSON string.
    try {
      const parsed: unknown = JSON.parse(error);
      if (isRecord(parsed)) return normalizeCmdError(parsed);
    } catch {
      // Not JSON; fall through to a generic network-ish error.
    }
    return new AppError('unknown');
  }

  if (error instanceof Error) {
    const normalised = new AppError('unknown');
    normalised.cause = error;
    return normalised;
  }

  return new AppError('unknown');
}

export function errorMessage(error: unknown): string {
  return strings.errors[normalizeCmdError(error).code];
}

/** Missing or invalid credentials are fixed in Settings, not by retrying. */
export function needsSettings(error: unknown): boolean {
  const code = normalizeCmdError(error).code;
  return code === 'missing_key' || code === 'invalid_key';
}

export function retryAfterSeconds(error: unknown): number | undefined {
  return normalizeCmdError(error).retryAfter;
}

/** Errors that are worth retrying automatically (transient upstream conditions). */
export function isRetryable(error: unknown): boolean {
  const code = normalizeCmdError(error).code;
  return code === 'network' || code === 'rate_limited' || code === 'server' || code === 'upstream';
}
