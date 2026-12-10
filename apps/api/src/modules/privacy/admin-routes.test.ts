import Fastify from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { deletionJobPreviewSchema, privacyAdminRoutes } from './admin-routes.js';
import { privacyRequestRoutes } from './requests.js';

const apps: ReturnType<typeof Fastify>[] = [];
afterEach(async () => { await Promise.all(apps.splice(0).map((app) => app.close())); });

function build() {
  const app = Fastify();
  apps.push(app);
  app.decorateRequest('identity', null);
  app.register(privacyAdminRoutes, { database: null, prefix: '/admin' });
  app.register(privacyRequestRoutes, { database: null, prefix: '/customer' });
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

describe('privacy deletion preview validation', () => {
  it('accepts only supported dry-run job types with an audit note', () => {
    expect(deletionJobPreviewSchema.safeParse({ jobType: 'DELETE', note: 'Preview the approved erasure request only.' }).success).toBe(true);
    expect(deletionJobPreviewSchema.safeParse({ jobType: 'PROCESSOR_PROPAGATION', note: 'Check processor notification requirements.' }).success).toBe(true);
  });

  it('rejects missing notes and unsupported job types', () => {
    expect(deletionJobPreviewSchema.safeParse({ jobType: 'DELETE', note: 'short' }).success).toBe(false);
    expect(deletionJobPreviewSchema.safeParse({ jobType: 'EXECUTE', note: 'This must not execute deletion.' }).success).toBe(false);
  });
});
