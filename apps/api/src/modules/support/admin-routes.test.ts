import { describe, expect, it } from 'vitest';
import { acknowledgeSchema, messageSchema, statusUpdateSchema } from './admin-routes.js';

describe('support staff workflow validation', () => {
  it('requires a substantive acknowledgement message', () => {
    expect(acknowledgeSchema.safeParse({ message: 'We have received your complaint and are reviewing it.' }).success).toBe(true);
    expect(acknowledgeSchema.safeParse({ message: 'ok' }).success).toBe(false);
  });

  it('supports customer-visible replies and internal notes', () => {
    expect(messageSchema.safeParse({ message: 'We have arranged a delivery investigation.' }).success).toBe(true);
    expect(messageSchema.safeParse({ message: 'Investigate courier delay.', internalNote: true }).success).toBe(true);
    expect(messageSchema.safeParse({ message: 'x'.repeat(4001) }).success).toBe(false);
  });

  it('requires a valid status and reason for status changes', () => {
    expect(statusUpdateSchema.safeParse({ status: 'RESOLVED', reason: 'Customer issue has been resolved.' }).success).toBe(true);
    expect(statusUpdateSchema.safeParse({ status: 'INVALID', reason: 'No' }).success).toBe(false);
  });
});
