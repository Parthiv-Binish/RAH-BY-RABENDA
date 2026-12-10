import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from './route.js';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('public catalogue proxy', () => {
  it('forwards only allow-listed pagination and filter parameters', async () => {
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('API_BASE_URL', 'https://api.example.test');
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ data: [], page: { limit: 24, nextCursor: null } }));
    vi.stubGlobal('fetch', fetchMock);

    const request = new NextRequest('http://localhost/api/catalogue/products?q=linen&category=shirts&limit=24&cursor=opaque');
    const response = await GET(request);

    expect(response.status).toBe(200);
    const [target, options] = fetchMock.mock.calls[0] as [URL, RequestInit];
    expect(target.origin).toBe('https://api.example.test');
    expect(target.pathname).toBe('/api/v1/catalogue/products');
    expect(target.searchParams.get('q')).toBe('linen');
    expect(target.searchParams.get('category')).toBe('shirts');
    expect(target.searchParams.get('limit')).toBe('24');
    expect(target.searchParams.get('cursor')).toBe('opaque');
    expect(options.method).toBe('GET');
    expect(options.redirect).toBe('error');
  });

  it('rejects unsupported query keys without contacting the API', async () => {
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('API_BASE_URL', 'https://api.example.test');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const response = await GET(new NextRequest('http://localhost/api/catalogue/products?upstream=https://evil.test'));
    expect(response.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects invalid page sizes', async () => {
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('API_BASE_URL', 'https://api.example.test');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const response = await GET(new NextRequest('http://localhost/api/catalogue/products?limit=500'));
    expect(response.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('fails closed when the production API origin is missing', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('API_BASE_URL', '');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const response = await GET(new NextRequest('https://shop.example.test/api/catalogue/products'));
    expect(response.status).toBe(503);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
