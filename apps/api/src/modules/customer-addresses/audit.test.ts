import { describe, expect, it } from 'vitest';
import {
  customerAddressAuditMetadata,
  customerAddressDeactivationAuditMetadata,
} from './audit.js';

describe('customer address audit metadata', () => {
  it('allows only non-PII address classification and default flags', () => {
    const metadata = customerAddressAuditMetadata({
      addressType: 'HOME',
      isDefaultShipping: true,
      isDefaultBilling: false,
    });

    expect(metadata).toEqual({
      addressType: 'HOME',
      isDefaultShipping: true,
      isDefaultBilling: false,
    });
    expect(Object.keys(metadata).sort()).toEqual([
      'addressType',
      'isDefaultBilling',
      'isDefaultShipping',
    ]);
  });

  it('does not serialise customer contact or address details', () => {
    const metadata = JSON.stringify(customerAddressAuditMetadata({
      addressType: 'WORK',
      isDefaultShipping: false,
      isDefaultBilling: true,
    }));

    for (const sensitiveValue of [
      'recipientName',
      'phone',
      'line1',
      'line2',
      'landmark',
      'postalCode',
      'postOffice',
      'locality',
      'city',
      'district',
      'state',
    ]) {
      expect(metadata).not.toContain(sensitiveValue);
    }
  });

  it('records deactivation without copying address content', () => {
    expect(customerAddressDeactivationAuditMetadata()).toEqual({
      status: 'INACTIVE',
      isDefaultShipping: false,
      isDefaultBilling: false,
    });
  });
});
