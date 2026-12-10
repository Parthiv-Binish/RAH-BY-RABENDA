import Fastify from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { createRateLimitHook, resetRateLimitMemoryForTests } from './rate-limit.js';

describe('API rate limiting', () => {
  afterEach(() => resetRateLimitMemoryForTests());

  it('limits authentication routes more strictly than general traffic', async () => {
    const app = Fastify();
    app.addHook('preHandler', createRateLimitHook(null, false));
    app.get('/api/v1/auth/login', async () => ({ ok: true }));
    for (let attempt = 0; attempt < 20; attempt += 1) {
      expect((await app.inject({ method: 'GET', url: '/api/v1/auth/login' })).statusCode).toBe(200);
    }
    const blocked = await app.inject({ method: 'GET', url: '/api/v1/auth/login' });
    expect(blocked.statusCode).toBe(429);
    expect(blocked.headers['retry-after']).toBeDefined();
    await app.close();
  });

  it('applies a tighter window to OTP endpoints', async () => {
    const app = Fastify();
    app.addHook('preHandler', createRateLimitHook(null, false));
    app.post('/api/v1/otp/send', async () => ({ ok: true }));
    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect((await app.inject({ method: 'POST', url: '/api/v1/otp/send' })).statusCode).toBe(200);
    }
    expect((await app.inject({ method: 'POST', url: '/api/v1/otp/send' })).statusCode).toBe(429);
    await app.close();
  });

  it('fails closed in production when the shared limiter is unavailable', async () => {
    const app = Fastify();
    app.addHook('preHandler', createRateLimitHook(null, true));
    app.get('/private', async () => ({ ok: true }));
    const response = await app.inject({ method: 'GET', url: '/private' });
    expect(response.statusCode).toBe(503);
    expect(response.json()).toMatchObject({ error: { code: 'RATE_LIMIT_UNAVAILABLE' } });
    await app.close();
  });

  it('does not rate limit health probes', async () => {
    const app = Fastify();
    app.addHook('preHandler', createRateLimitHook(null, true));
    app.get('/health/ready', async () => ({ status: 'ready' }));
    expect((await app.inject({ method: 'GET', url: '/health/ready' })).statusCode).toBe(200);
    await app.close();
  });
});
