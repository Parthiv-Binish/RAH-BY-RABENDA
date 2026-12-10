import Fastify from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { creditNoteDraftSchema, financeAdminRoutes, financeListQuerySchema } from './admin-routes.js';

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

describe('credit note draft validation', () => {
  const validDraft = {
    creditNoteNumber: 'CN/2026/0001',
    invoiceId: '11111111-1111-4111-8111-111111111111',
    refundRequestId: '22222222-2222-4222-8222-222222222222',
    returnRequestId: '33333333-3333-4333-8333-333333333333',
    issueDate: '2026-12-10',
    reason: 'Approved customer return and settled refund.',
    taxableValueMinor: 10000,
    cgstMinor: 900,
    sgstMinor: 900,
    igstMinor: 0,
    cessMinor: 0,
  };

  it('accepts a bounded tax component draft', () => {
    const result = creditNoteDraftSchema.safeParse(validDraft);
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.cgstMinor + result.data.sgstMinor + result.data.igstMinor + result.data.cessMinor).toBe(1800);
  });

  it('rejects invalid identifiers and impossible dates', () => {
    expect(creditNoteDraftSchema.safeParse({ ...validDraft, invoiceId: 'bad' }).success).toBe(false);
    expect(creditNoteDraftSchema.safeParse({ ...validDraft, issueDate: '2026-02-31' }).success).toBe(false);
  });

  it('rejects unknown properties, incomplete reasons and negative tax', () => {
    expect(creditNoteDraftSchema.safeParse({ ...validDraft, paymentProviderSecret: 'never-accept' }).success).toBe(false);
    expect(creditNoteDraftSchema.safeParse({ ...validDraft, reason: 'ok' }).success).toBe(false);
    expect(creditNoteDraftSchema.safeParse({ ...validDraft, igstMinor: -1 }).success).toBe(false);
  });
});
