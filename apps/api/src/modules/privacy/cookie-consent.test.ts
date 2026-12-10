import { createHash } from 'node:crypto';
import Fastify from 'fastify';
import type { Pool } from 'pg';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cookieConsentRoutes } from './cookie-consent.js';

const apps: ReturnType<typeof Fastify>[] = [];
afterEach(async () => { await Promise.all(apps.splice(0).map((app) => app.close())); });

function build(query = vi.fn(async (_sql: string, _params?: unknown[]) => ({ rows: [] as Record<string, unknown>[] }))) {
  const app = Fastify();
  apps.push(app);
  const database = { query } as unknown as Pool;
  app.register(cookieConsentRoutes, { database });
  return { app, query };
}

describe('cookie consent receipt API', () => {
  it('returns no saved preference for a first-time visitor', async () => {
    const { app, query } = build();
    const response = await app.inject({ method: 'GET', url: '/' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ data: null });
    expect(query).not.toHaveBeenCalled();
  });

  it('looks up the latest receipt using only a SHA-256 visitor reference', async () => {
    const preference = { necessary: true, analytics: false, personalization: true, marketing: false, policyVersion: '2026-12-09' };
    const query = vi.fn(async (_sql: string, _params?: unknown[]) => ({ rows: [preference] }));
    const { app } = build(query);
    const visitorId = '123e4567-e89b-12d3-a456-426614174000';
    const response = await app.inject({
      method: 'GET', url: '/',
      headers: { cookie: `rah_visitor_id=${visitorId}` },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ data: preference });
    expect(query.mock.calls[0]?.[1]).toEqual([createHash('sha256').update(visitorId).digest('hex')]);
  });

  it('rejects invalid preference payloads without writing a receipt', async () => {
    const { app, query } = build();
    const response = await app.inject({
      method: 'POST', url: '/',
      payload: { necessary: false, analytics: true, personalization: false, marketing: false, policyVersion: 'v1' },
    });
    expect(response.statusCode).toBe(400);
    expect(query).not.toHaveBeenCalled();
  });
});
