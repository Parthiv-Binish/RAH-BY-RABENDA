import { describe, expect, it } from 'vitest';
import { safeAdminReturnTo } from './auth-url.js';

describe('safe admin return path', () => {
  it('allows internal admin paths and query strings', () => {
    expect(safeAdminReturnTo('/admin/catalogue?tab=drafts')).toBe('/admin/catalogue?tab=drafts');
  });
  it('rejects external, protocol-relative and non-admin destinations', () => {
    expect(safeAdminReturnTo('https://evil.example')).toBe('/admin/catalogue');
    expect(safeAdminReturnTo('//evil.example/admin')).toBe('/admin/catalogue');
    expect(safeAdminReturnTo('/account')).toBe('/admin/catalogue');
    expect(safeAdminReturnTo('/admin/../account')).toBe('/admin/catalogue');
  });
  it('rejects backslash-based URL confusion', () => {
    expect(safeAdminReturnTo('/admin\\\\evil.example')).toBe('/admin/catalogue');
  });
});
