import { describe, expect, it } from 'vitest';
import { resolveApiBaseUrl } from './api-base-url';

describe('resolveApiBaseUrl', () => {
  it('allows HTTPS API origins in production', () => {
    expect(resolveApiBaseUrl('https://api.example.in', 'production')).toBe('https://api.example.in');
  });

  it('allows only the named private Docker API endpoint over HTTP in production', () => {
    expect(resolveApiBaseUrl('http://api:4000', 'production')).toBe('http://api:4000');
  });

  it('rejects arbitrary clear-text production API origins', () => {
    expect(resolveApiBaseUrl('http://api.example.in', 'production')).toBeNull();
    expect(resolveApiBaseUrl('http://api:3000', 'production')).toBeNull();
    expect(resolveApiBaseUrl('http://localhost:4000', 'production')).toBeNull();
  });

  it('rejects credentials, paths, queries and malformed URLs', () => {
    expect(resolveApiBaseUrl('https://user:pass@api.example.in', 'production')).toBeNull();
    expect(resolveApiBaseUrl('https://api.example.in/private', 'production')).toBeNull();
    expect(resolveApiBaseUrl('https://api.example.in/?token=x', 'production')).toBeNull();
    expect(resolveApiBaseUrl('not a URL', 'production')).toBeNull();
  });

  it('uses localhost only outside production when no URL is configured', () => {
    expect(resolveApiBaseUrl(undefined, 'development')).toBe('http://localhost:4000');
    expect(resolveApiBaseUrl(undefined, 'production')).toBeNull();
  });
});
