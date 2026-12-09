import { describe, expect, it } from 'vitest';
import { calculateGst, gstRateToBasisPoints } from './gst.js';

describe('GST calculator', () => {
  it('splits intra-state GST into CGST and SGST', () => {
    expect(calculateGst({ amountMinor: 10000, gstRate: '18.00', priceTaxMode: 'EXCLUSIVE', intraState: true }))
      .toEqual({ taxableMinor: 10000, taxMinor: 1800, cgstMinor: 900, sgstMinor: 900, igstMinor: 0, grossMinor: 11800 });
  });

  it('uses IGST for inter-state supply', () => {
    expect(calculateGst({ amountMinor: 10000, gstRate: '18.00', priceTaxMode: 'EXCLUSIVE', intraState: false }))
      .toEqual({ taxableMinor: 10000, taxMinor: 1800, cgstMinor: 0, sgstMinor: 0, igstMinor: 1800, grossMinor: 11800 });
  });

  it('extracts inclusive tax using integer paise rounding', () => {
    expect(calculateGst({ amountMinor: 11800, gstRate: '18.00', priceTaxMode: 'INCLUSIVE', intraState: true }))
      .toEqual({ taxableMinor: 10000, taxMinor: 1800, cgstMinor: 900, sgstMinor: 900, igstMinor: 0, grossMinor: 11800 });
  });

  it('preserves paise when split tax is an odd amount', () => {
    const result = calculateGst({ amountMinor: 10001, gstRate: '5.00', priceTaxMode: 'EXCLUSIVE', intraState: true });
    expect(result.taxMinor).toBe(500);
    expect(result.cgstMinor + result.sgstMinor).toBe(result.taxMinor);
  });

  it('rejects malformed rates and unsafe amounts', () => {
    expect(() => gstRateToBasisPoints('18.001')).toThrow();
    expect(() => gstRateToBasisPoints('101')).toThrow();
    expect(() => calculateGst({ amountMinor: Number.MAX_SAFE_INTEGER + 1, gstRate: '5', priceTaxMode: 'EXCLUSIVE', intraState: false })).toThrow();
  });
});
