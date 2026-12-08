import { describe, expect, it } from 'vitest';
import { mergeRequestHeaders } from './request-headers';

describe('mergeRequestHeaders', () => {
  it('keeps per-request authorization and content type', () => {
    const headers = mergeRequestHeaders(
      { Accept: 'application/json', 'User-Agent': 'Vela v1.0', 'Api-Key': 'key' },
      { 'Content-Type': 'application/json', Authorization: 'Bearer token' },
    );

    expect(headers.get('Accept')).toBe('application/json');
    expect(headers.get('User-Agent')).toBe('Vela v1.0');
    expect(headers.get('Api-Key')).toBe('key');
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(headers.get('Authorization')).toBe('Bearer token');
  });

  it('lets explicit headers override defaults', () => {
    const headers = mergeRequestHeaders(
      { Accept: 'application/json' },
      { Accept: '*/*' },
      { Accept: 'text/plain' },
    );

    expect(headers.get('Accept')).toBe('text/plain');
  });
});
