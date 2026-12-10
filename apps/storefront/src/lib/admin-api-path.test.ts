import { describe, expect, it } from 'vitest';
import { adminApiPath } from './admin-api-path';

describe('adminApiPath', () => {
  it('keeps normal operations endpoints under the operations API namespace', () => {
    expect(adminApiPath(['orders'])).toBe('/api/v1/admin/orders');
  });

  it('maps the operations shipment desk to the dedicated shipment API', () => {
    expect(adminApiPath(['shipments'])).toBe('/api/v1/admin/shipments/');
    expect(adminApiPath(['shipments', 'order-id'])).toBe('/api/v1/admin/shipments/order-id');
    expect(adminApiPath(['shipments', 'shipment-id', 'status'])).toBe('/api/v1/admin/shipments/shipment-id/status');
  });

  it('encodes each path segment independently', () => {
    expect(adminApiPath(['shipments', 'id with space'])).toBe('/api/v1/admin/shipments/id%20with%20space');
  });
});
