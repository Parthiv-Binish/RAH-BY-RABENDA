import { describe, expect, it } from 'vitest';
import { departmentCreateSchema } from './schemas.js';

describe('departmentCreateSchema', () => {
  it('accepts a well-formed master record and change reason', () => {
    expect(departmentCreateSchema.safeParse({ code: 'HOME_LIVING', name: 'Home & Living', reason: 'Adding a new approved department' }).success).toBe(true);
  });
  it('rejects lowercase codes, short reasons and unexpected fields', () => {
    expect(departmentCreateSchema.safeParse({ code: 'home', name: 'Home', reason: 'ok' }).success).toBe(false);
    expect(departmentCreateSchema.safeParse({ code: 'HOME', name: 'Home', reason: 'Approved change reason', isAdmin: true }).success).toBe(false);
  });
});
