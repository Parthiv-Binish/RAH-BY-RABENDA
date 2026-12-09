import { describe, expect, it } from 'vitest';
import { formatMoney } from './format-money';

describe('formatMoney', () => {
  it('formats integer minor units as INR', () => {
    expect(formatMoney(123450)).toContain('1,234.50');
  });
  it('rejects floating-point minor units', () => {
    expect(() => formatMoney(12.5)).toThrow(TypeError);
  });
});
