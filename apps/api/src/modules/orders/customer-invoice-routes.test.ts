import Fastify from 'fastify';
import type { Pool, QueryResult } from 'pg';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../identity/oidc.js', () => ({
  requireIdentity: async (request: { identity?: { issuer: string; subject: string; amr: string[]; acr: string | null } }) => {
    request.identity = { issuer: 'https://issuer.example', subject: 'customer-subject', amr: [], acr: null };
  },
}));

import { customerInvoiceRoutes } from './customer-invoice-routes.js';

const customerId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const orderId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const invoiceId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

function makeDatabase(invoiceRows: unknown[] = [], itemRows: unknown[] = []) {
  const query = vi.fn()
    .mockResolvedValueOnce({ rows: [{ id: customerId }] })
    .mockResolvedValueOnce({ rows: invoiceRows })
    .mockResolvedValueOnce({ rows: itemRows });
  return { query } as unknown as Pool & { query: ReturnType<typeof vi.fn> };
}

describe('customer invoice route', () => {
  beforeEach(() => vi.clearAllMocks());

  it('returns the issued invoice snapshot and its lines for the authenticated owner', async () => {
    const invoice = {
      id: invoiceId, invoiceNumber: 'INV-001', invoiceDate: '2026-12-01',
      seller: { legalName: 'Seller snapshot' }, buyer: { name: 'Buyer snapshot' },
      placeOfSupply: 'Telangana', currency: 'INR', taxableValueMinor: '10000',
      cgstMinor: '900', sgstMinor: '900', igstMinor: '0', cessMinor: '0',
      discountMinor: '0', shippingMinor: '0', totalMinor: '11800',
      issuedAt: new Date('2026-12-01T00:00:00.000Z'),
    };
    const line = { description: 'Product snapshot', hsnSac: '1234', quantity: '1.000', unitPriceMinor: '10000',
      taxableValueMinor: '10000', gstRate: '18.00', cgstMinor: '900', sgstMinor: '900',
      igstMinor: '0', cessMinor: '0', lineTotalMinor: '11800' };
    const database = makeDatabase([invoice], [line]);
    const app = Fastify();
    await app.register(customerInvoiceRoutes, { database });

    const response = await app.inject({ method: 'GET', url: `/${orderId}/invoice` });

    expect(response.statusCode).toBe(200);
    expect(response.json().data).toEqual({ ...invoice, items: [line] });
    expect(database.query).toHaveBeenCalledTimes(3);
    expect(database.query.mock.calls[0]?.[1]).toEqual(['https://issuer.example', 'customer-subject']);
    expect(database.query.mock.calls[1]?.[1]).toEqual([orderId, customerId]);
    expect(database.query.mock.calls[2]?.[1]).toEqual([invoiceId]);
    await app.close();
  });

  it('returns the same not-found response for missing and non-owned invoices', async () => {
    const database = makeDatabase([]);
    const app = Fastify();
    await app.register(customerInvoiceRoutes, { database });

    const response = await app.inject({ method: 'GET', url: `/${orderId}/invoice` });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('INVOICE_NOT_FOUND');
    expect(database.query).toHaveBeenCalledTimes(2);
    await app.close();
  });

  it('rejects malformed order identifiers before querying invoice data', async () => {
    const database = makeDatabase();
    const app = Fastify();
    await app.register(customerInvoiceRoutes, { database });

    const response = await app.inject({ method: 'GET', url: '/not-a-uuid/invoice' });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('VALIDATION_ERROR');
    expect(database.query).not.toHaveBeenCalled();
    await app.close();
  });

  it('fails closed when the database is unavailable', async () => {
    const app = Fastify();
    await app.register(customerInvoiceRoutes, { database: null });

    const response = await app.inject({ method: 'GET', url: `/${orderId}/invoice` });

    expect(response.statusCode).toBe(503);
    expect(response.json().error.code).toBe('INVOICE_UNAVAILABLE');
    await app.close();
  });
});
