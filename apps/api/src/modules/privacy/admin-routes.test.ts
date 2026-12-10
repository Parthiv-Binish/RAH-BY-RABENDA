import Fastify from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { privacyAdminRoutes } from './admin-routes.js';
import { privacyRequestRoutes } from './requests.js';

const apps: ReturnType<typeof Fastify>[] = [];
afterEach(async () => { await Promise.all(apps.splice(0).map((app) => app.close())); });

function build() {
  const app = Fastify();
  apps.push(app);
  app.decorateRequest('identity', null);
  app.register(privacyAdminRoutes, { database: null }, { prefix: '/admin' });
  app.register(privacyRequestRoutes, { database: null }, { prefix: '/customer' });
  return app;
}

describe('privacy request authorization', () => {
  it('requires an authenticated staff identity before exposing the case queue', async () => {
    const app = build();
    const response = await app.inject({ method: 'GET', url: '/admin/requests' });
    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({ error: { code: 'UNAUTHENTICATED' } });
  });

  it('requires an authenticated customer identity before creating a request', async () => {
    const app = build();
    const response = await app.inject({
      method: 'POST', url: '/customer',
      payload: { requestType: 'ACCESS', details: 'Please provide a summary of my personal data.' },
    });
    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({ error: { code: 'UNAUTHENTICATED' } });
  });
});
