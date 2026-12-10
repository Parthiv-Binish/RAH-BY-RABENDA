import Fastify from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../access/guards.js', () => ({
  requirePermission: (_database: unknown, permission: string) => async (
    request: { headers: Record<string, string | string[] | undefined> },
    reply: { code: (status: number) => { send: (body: unknown) => unknown } },
  ) => {
    const header = request.headers['x-test-permissions'];
    const grants = typeof header === 'string' ? header.split(',') : [];
    if (!grants.includes(permission)) {
      return reply.code(403).send({ error: { code: 'FORBIDDEN' } });
    }
  },
}));

import { adminCatalogueRoutes } from './routes.js';
import { productMediaAdminRoutes } from './media-routes.js';

const apps: ReturnType<typeof Fastify>[] = [];
const productId = '11111111-1111-4111-8111-111111111111';
const categoryId = '22222222-2222-4222-8222-222222222222';
const mediaId = '33333333-3333-4333-8333-333333333333';

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

function build() {
  const app = Fastify();
  apps.push(app);
  app.register(adminCatalogueRoutes, { database: null, prefix: '/admin' });
  app.register(productMediaAdminRoutes, { database: null, prefix: '/admin' });
  return app;
}

describe('admin catalogue route authorization', () => {
  it('blocks read-only staff from creating and updating categories', async () => {
    const app = build();
    const create = await app.inject({
      method: 'POST',
      url: '/admin/categories',
      headers: { 'x-test-permissions': 'catalogue.product.read' },
      payload: {},
    });
    const update = await app.inject({
      method: 'PATCH',
      url: `/admin/categories/${categoryId}`,
      headers: { 'x-test-permissions': 'catalogue.product.read' },
      payload: {},
    });
    expect(create.statusCode).toBe(403);
    expect(update.statusCode).toBe(403);
  });

  it('requires master_data.category.write for category authoring', async () => {
    const app = build();
    const create = await app.inject({
      method: 'POST',
      url: '/admin/categories',
      headers: { 'x-test-permissions': 'master_data.category.write' },
      payload: {},
    });
    const update = await app.inject({
      method: 'PATCH',
      url: `/admin/categories/${categoryId}`,
      headers: { 'x-test-permissions': 'master_data.category.write' },
      payload: {},
    });
    expect(create.statusCode).toBe(503);
    expect(update.statusCode).toBe(503);
  });

  it('requires catalogue.attribute.write for attribute definitions', async () => {
    const app = build();
    const denied = await app.inject({
      method: 'POST',
      url: '/admin/attributes',
      headers: { 'x-test-permissions': 'catalogue.product.read' },
      payload: {},
    });
    const allowed = await app.inject({
      method: 'POST',
      url: '/admin/attributes',
      headers: { 'x-test-permissions': 'catalogue.attribute.write' },
      payload: {},
    });
    expect(denied.statusCode).toBe(403);
    expect(allowed.statusCode).toBe(503);
  });

  it('requires catalogue.product.write for typed product attribute assignments', async () => {
    const app = build();
    const denied = await app.inject({
      method: 'PUT',
      url: `/admin/products/${productId}/attributes`,
      headers: { 'x-test-permissions': 'catalogue.product.read' },
      payload: [],
    });
    const allowed = await app.inject({
      method: 'PUT',
      url: `/admin/products/${productId}/attributes`,
      headers: { 'x-test-permissions': 'catalogue.product.write' },
      payload: [],
    });
    expect(denied.statusCode).toBe(403);
    expect(allowed.statusCode).toBe(503);
  });

  it('requires catalogue.media.write for upload, completion, update and deletion', async () => {
    const app = build();
    const requests = [
      { method: 'POST' as const, url: `/admin/products/${productId}/media/upload-intents`, payload: {} },
      { method: 'POST' as const, url: `/admin/media/${mediaId}/complete`, payload: {} },
      { method: 'PATCH' as const, url: `/admin/media/${mediaId}`, payload: {} },
      { method: 'DELETE' as const, url: `/admin/media/${mediaId}` },
    ];
    for (const request of requests) {
      const denied = await app.inject({
        ...request,
        headers: { 'x-test-permissions': 'catalogue.product.read' },
      });
      const allowed = await app.inject({
        ...request,
        headers: { 'x-test-permissions': 'catalogue.media.write' },
      });
      expect(denied.statusCode).toBe(403);
      expect(allowed.statusCode).toBe(503);
    }
  });

  it('keeps media listing behind catalogue.product.read rather than media write', async () => {
    const app = build();
    const denied = await app.inject({
      method: 'GET',
      url: `/admin/products/${productId}/media`,
      headers: { 'x-test-permissions': 'catalogue.media.write' },
    });
    const allowed = await app.inject({
      method: 'GET',
      url: `/admin/products/${productId}/media`,
      headers: { 'x-test-permissions': 'catalogue.product.read' },
    });
    expect(denied.statusCode).toBe(403);
    expect(allowed.statusCode).toBe(503);
  });
});
