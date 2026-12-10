import Fastify from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { financeAdminRoutes, financeListQuerySchema } from './admin-routes.js';

const apps: ReturnType<typeof Fastify>[] = [];
afterEach(async () => { await Promise.all(apps.splice(0).map((app) => app.close())); });

describe('finance operations query validation', () => {
  it('accepts bounded status and list size filters', () => {
    expect(financeListQuerySchema.safeParse({ limit: '100', status: 'POSTED' }).success).toBe(true);
    expect(financeListQuerySchema.safeParse({}).success).toBe(true);
  });
  it('rejects invalid limits and unexpected properties', () => {
    expect(financeListQuerySchema.safeParse({ limit: 101 }).success).toBe(false);
    expect(financeListQuerySchema.safeParse({ limit: 0 }).success).toBe(false);
    expect(financeListQuerySchema.safeParse({ rawSql: 'DROP TABLE' }).success).toBe(false);
  });
  it('requires an authenticated staff identity for finance overview access', async () => {
    const app = Fastify();
    apps.push(app);
    app.decorateRequest('identity', null);
    app.register(financeAdminRoutes, { database: null, prefix: '/admin/finance' });
    const response = await app.inject({ method: 'GET', url: '/admin/finance/overview' });
    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({ error: { code: 'UNAUTHENTICATED' } });
  });
});
