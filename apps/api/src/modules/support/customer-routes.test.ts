import { describe, expect, it } from 'vitest';
import { createTicketSchema } from './customer-routes.js';

const validTicket = {
  subject: 'My order has not arrived',
  category: 'DELIVERY',
  orderId: '00000000-0000-4000-8000-000000000001',
  message: 'The order status has not changed and the expected delivery date has passed.',
};

describe('customer grievance ticket input', () => {
  it('accepts a complete support request with an optional related order', () => {
    expect(createTicketSchema.safeParse(validTicket).success).toBe(true);
  });

  it('defaults category to OTHER when omitted', () => {
    const parsed = createTicketSchema.safeParse({ subject: 'Account access issue', message: 'I cannot access my customer account.' });
    expect(parsed.success && parsed.data.category).toBe('OTHER');
  });

  it('rejects invalid order IDs, short messages and unknown fields', () => {
    expect(createTicketSchema.safeParse({ ...validTicket, orderId: 'bad-id' }).success).toBe(false);
    expect(createTicketSchema.safeParse({ ...validTicket, message: 'help' }).success).toBe(false);
    expect(createTicketSchema.safeParse({ ...validTicket, internalNote: true }).success).toBe(false);
  });
});
