import { describe, expect, it } from 'vitest';
import { hasPermission, type PermissionGrant } from './authorization.js';

const grants: PermissionGrant[] = [
  { permission: 'catalogue.product.read', scopeType: 'GLOBAL', scopeId: null },
  { permission: 'inventory.adjust', scopeType: 'WAREHOUSE', scopeId: 'warehouse-a' },
  { permission: 'orders.refund.approve', scopeType: 'GLOBAL', scopeId: null, expiresAt: '2020-01-01T00:00:00.000Z' },
];

describe('hasPermission', () => {
  it('allows global grants in a resource scope', () => expect(hasPermission(grants, 'catalogue.product.read', { type: 'STORE', id: 'store-a' })).toBe(true));
  it('requires exact match for scoped grants', () => {
    expect(hasPermission(grants, 'inventory.adjust', { type: 'WAREHOUSE', id: 'warehouse-a' })).toBe(true);
    expect(hasPermission(grants, 'inventory.adjust', { type: 'WAREHOUSE', id: 'warehouse-b' })).toBe(false);
  });
  it('rejects expired grants', () => expect(hasPermission(grants, 'orders.refund.approve', { type: 'GLOBAL' })).toBe(false));
  it('denies missing permissions', () => expect(hasPermission(grants, 'staff.delete', { type: 'GLOBAL' })).toBe(false));
});
