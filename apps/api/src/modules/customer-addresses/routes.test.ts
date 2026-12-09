import { describe, expect, it } from 'vitest';
import { createAddressSchema } from './routes.js';

const validAddress = {
  addressType: 'HOME',
  recipientName: 'Test Customer',
  phone: '+919876543210',
  line1: '12 Example Road',
  line2: 'Flat 3',
  landmark: 'Near the park',
  postalCodeId: '00000000-0000-4000-8000-000000000001',
  postOfficeId: '00000000-0000-4000-8000-000000000002',
  isDefaultShipping: true,
  isDefaultBilling: true,
};

describe('customer address input', () => {
  it('accepts a complete Indian address with valid contact details', () => {
    expect(createAddressSchema.safeParse(validAddress).success).toBe(true);
  });

  it('rejects invalid phone numbers, missing postal references and unknown fields', () => {
    expect(createAddressSchema.safeParse({ ...validAddress, phone: '123' }).success).toBe(false);
    expect(createAddressSchema.safeParse({ ...validAddress, postalCodeId: 'not-a-uuid' }).success).toBe(false);
    expect(createAddressSchema.safeParse({ ...validAddress, internalUserId: 'other-customer' }).success).toBe(false);
  });

  it('bounds names and address lines', () => {
    expect(createAddressSchema.safeParse({ ...validAddress, recipientName: 'x' }).success).toBe(false);
    expect(createAddressSchema.safeParse({ ...validAddress, line1: 'x'.repeat(241) }).success).toBe(false);
  });
});
