import Fastify from 'fastify';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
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

import { operationsAdminRoutes } from './operations-routes.js';

const apps: ReturnType<typeof Fastify>[] = [];
const warehouseId = '11111111-1111-4111-8111-111111111111';
const variantId = '22222222-2222-4222-8222-222222222222';
const countId = '33333333-3333-4333-8333-333333333333';

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

function build() {
  const app = Fastify();
  apps.push(app);
  app.register(operationsAdminRoutes, { database: null, prefix: '/admin' });
  return app;
}

describe('cycle count write permissions', () => {
  it('does not allow inventory.read to create a cycle count', async () => {
    const app = build();
    const response = await app.inject({
      method: 'POST',
      url: '/admin/cycle-counts',
      headers: { 'x-test-permissions': 'inventory.read' },
      payload: {
        idempotencyKey: 'cycle-count-request-0001',
        warehouseId,
        variantIds: [variantId],
      },
    });
    expect(response.statusCode).toBe(403);
  });

  it('requires inventory.count.create for cycle count creation', async () => {
    const app = build();
    const response = await app.inject({
      method: 'POST',
      url: '/admin/cycle-counts',
      headers: { 'x-test-permissions': 'inventory.count.create' },
      payload: {
        idempotencyKey: 'cycle-count-request-0001',
        warehouseId,
        variantIds: [variantId],
      },
    });
    expect(response.statusCode).toBe(503);
    expect(response.json()).toMatchObject({ error: { code: 'INVENTORY_UNAVAILABLE' } });
  });

  it('does not allow inventory.read to submit physical count results', async () => {
    const app = build();
    const response = await app.inject({
      method: 'POST',
      url: `/admin/cycle-counts/${countId}/submit`,
      headers: { 'x-test-permissions': 'inventory.read' },
      payload: {
        warehouseId,
        items: [{ variantId, countedQuantity: 2, reasonCode: 'RECOUNT' }],
      },
    });
    expect(response.statusCode).toBe(403);
  });

  it('requires inventory.count.submit for physical count submission', async () => {
    const app = build();
    const response = await app.inject({
      method: 'POST',
      url: `/admin/cycle-counts/${countId}/submit`,
      headers: { 'x-test-permissions': 'inventory.count.submit' },
      payload: {
        warehouseId,
        items: [{ variantId, countedQuantity: 2, reasonCode: 'RECOUNT' }],
      },
    });
    expect(response.statusCode).toBe(503);
    expect(response.json()).toMatchObject({ error: { code: 'INVENTORY_UNAVAILABLE' } });
  });

  it('seeds create, submit and separate approval permissions for warehouse managers', () => {
    const seed = readFileSync(resolve(process.cwd(), '../../db/seeds/0002_operations_permissions.sql'), 'utf8');
    expect(seed).toContain("'inventory.count.create'");
    expect(seed).toContain("'inventory.count.submit'");
    expect(seed).toContain("'inventory.count.approve'");
  });
});
