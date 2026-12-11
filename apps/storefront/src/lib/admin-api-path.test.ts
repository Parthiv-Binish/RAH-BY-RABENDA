import { describe, expect, it } from 'vitest';
import { adminApiPath } from './admin-api-path';

describe('adminApiPath', () => {
  it('keeps normal operations endpoints under the operations API namespace', () => {
    expect(adminApiPath(['orders'])).toBe('/api/v1/admin/orders');
  });

  it('maps the finance workspace to the dedicated finance API', () => {
    expect(adminApiPath(['finance'])).toBe('/api/v1/admin/finance');
    expect(adminApiPath(['finance', 'overview'])).toBe('/api/v1/admin/finance/overview');
    expect(adminApiPath(['finance', 'reconciliation-runs'])).toBe('/api/v1/admin/finance/reconciliation-runs');
  });

  it('maps procurement endpoints to the operations API namespace', () => {
    expect(adminApiPath(['purchase-orders'])).toBe('/api/v1/admin/operations/purchase-orders');
    expect(adminApiPath(['purchase-orders', 'po-id', 'approve'])).toBe('/api/v1/admin/operations/purchase-orders/po-id/approve');
    expect(adminApiPath(['suppliers'])).toBe('/api/v1/admin/operations/suppliers');
    expect(adminApiPath(['purchase-order-variants'])).toBe('/api/v1/admin/operations/purchase-order-variants');
    expect(adminApiPath(['goods-receipts', 'receipt-id', 'quality-check'])).toBe('/api/v1/admin/operations/goods-receipts/receipt-id/quality-check');
  });

  it('maps the operations inventory workspace to the dedicated inventory API', () => {
    expect(adminApiPath(['inventory'])).toBe('/api/v1/admin/inventory');
    expect(adminApiPath(['inventory', 'balances'])).toBe('/api/v1/admin/inventory/balances');
    expect(adminApiPath(['inventory', 'replenishment-policy'])).toBe('/api/v1/admin/inventory/replenishment-policy');
  });

  it('maps the operations shipment desk to the dedicated shipment API', () => {
    expect(adminApiPath(['shipments'])).toBe('/api/v1/admin/shipments');
    expect(adminApiPath(['shipments', 'order-id'])).toBe('/api/v1/admin/shipments/order-id');
    expect(adminApiPath(['shipments', 'shipment-id', 'status'])).toBe('/api/v1/admin/shipments/shipment-id/status');
  });

  it('encodes each path segment independently', () => {
    expect(adminApiPath(['shipments', 'id with space'])).toBe('/api/v1/admin/shipments/id%20with%20space');
  });
});
