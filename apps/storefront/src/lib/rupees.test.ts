import { describe, expect, it } from 'vitest';
import { rupeesToMinor } from './rupees';

describe('rupeesToMinor', () => {
  it('parses whole and fractional rupees exactly', () => {
    expect(rupeesToMinor('10')).toBe(1000);
    expect(rupeesToMinor('10.5')).toBe(1050);
    expect(rupeesToMinor('10.50')).toBe(1050);
    expect(rupeesToMinor('0.01')).toBe(1);
  });
  it('rejects excess decimal places, negative values and malformed input', () => {
    expect(rupeesToMinor('10.555')).toBeNull();
    expect(rupeesToMinor('-1')).toBeNull();
    expect(rupeesToMinor('1e3')).toBeNull();
    expect(rupeesToMinor('')).toBeNull();
  });
  it('bounds values to the configured ten-digit rupee limit', () => {
    expect(rupeesToMinor('10000000000.00')).toBe(1_000_000_000_000);
    expect(rupeesToMinor('10000000000.01')).toBeNull();
  });
});
