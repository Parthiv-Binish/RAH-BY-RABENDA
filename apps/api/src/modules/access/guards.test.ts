import Fastify from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { requirePermission } from './guards.js';

const apps: ReturnType<typeof Fastify>[] = [];

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

describe('staff permission guard authentication', () => {
  it('runs OIDC verification before evaluating staff permission grants', async () => {
    const app = Fastify();
    apps.push(app);
    app.decorateRequest('identity', null);
    app.get('/protected', {
      preHandler: requirePermission(null, 'inventory.read', () => ({ type: 'GLOBAL' })),
    }, async () => ({ ok: true }));

    const response = await app.inject({
      method: 'GET',
      url: '/protected',
      headers: { authorization: 'Bearer test-token' },
    });

    expect(response.statusCode).toBe(503);
    expect(response.json()).toMatchObject({
      error: { code: 'AUTH_NOT_CONFIGURED' },
    });
  });

  it('rejects requests without a bearer token', async () => {
    const app = Fastify();
    apps.push(app);
    app.decorateRequest('identity', null);
    app.get('/protected', {
      preHandler: requirePermission(null, 'inventory.read', () => ({ type: 'GLOBAL' })),
    }, async () => ({ ok: true }));

    const response = await app.inject({ method: 'GET', url: '/protected' });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({
      error: { code: 'UNAUTHENTICATED' },
    });
  });
});
