import { describe, expect, it } from 'vitest';
import { AppError, errorMessage, isAppError, isRetryable, normalizeCmdError } from './errors';

describe('normalizeCmdError', () => {
  it('preserves AppError instances', () => {
    const original = new AppError('rate_limited', 'Slow down', 30);
    expect(normalizeCmdError(original)).toBe(original);
  });

  it('normalises the IPC CmdError shape', () => {
    const error = normalizeCmdError({
      code: 'not_found',
      message: 'No such title',
      retryAfter: 12,
    });
    expect(error.code).toBe('not_found');
    expect(error.message).toBe('No such title');
    expect(error.retryAfter).toBe(12);
    expect(isAppError(error)).toBe(true);
  });

  it('accepts snake_case retry_after', () => {
    expect(normalizeCmdError({ code: 'rate_limited', retry_after: '5' }).retryAfter).toBe(5);
  });

  it('falls back to a generic code for unknown shapes', () => {
    expect(normalizeCmdError(new Error('boom')).code).toBe('unknown');
    expect(normalizeCmdError('oops').code).toBe('unknown');
    expect(normalizeCmdError(null).message).toBe('Something unexpected happened. Try again.');
  });

  it('does not trust unknown error codes', () => {
    const error = normalizeCmdError({ code: 'secret_leak', message: 'raw details' });
    expect(error.code).toBe('unknown');
    expect(errorMessage(error)).not.toContain('raw details');
  });
});

describe('isRetryable', () => {
  it('only retries transient failures', () => {
    expect(isRetryable(new AppError('network'))).toBe(true);
    expect(isRetryable(new AppError('rate_limited'))).toBe(true);
    expect(isRetryable(new AppError('invalid_key'))).toBe(false);
    expect(isRetryable(new AppError('unsafe_url'))).toBe(false);
  });
});
