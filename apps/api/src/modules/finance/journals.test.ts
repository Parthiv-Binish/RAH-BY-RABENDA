import { describe, expect, it } from 'vitest';
import { JournalValidationError, validateJournalLines } from './journals.js';

describe('finance journal validation', () => {
  it('accepts balanced debit and credit lines', () => {
    expect(() => validateJournalLines([
      { accountCode: 'CASH', debitMinor: 12500, creditMinor: 0 },
      { accountCode: 'SALES', debitMinor: 0, creditMinor: 12500 },
    ])).not.toThrow();
  });
  it('rejects unbalanced journals and lines with both sides', () => {
    expect(() => validateJournalLines([
      { accountCode: 'CASH', debitMinor: 12500, creditMinor: 0 },
      { accountCode: 'SALES', debitMinor: 0, creditMinor: 12000 },
    ])).toThrow(JournalValidationError);
    expect(() => validateJournalLines([
      { accountCode: 'CASH', debitMinor: 100, creditMinor: 100 },
      { accountCode: 'SALES', debitMinor: 0, creditMinor: 0 },
    ])).toThrow(JournalValidationError);
  });
  it('rejects floating point minor units', () => {
    expect(() => validateJournalLines([
      { accountCode: 'CASH', debitMinor: 10.5, creditMinor: 0 },
      { accountCode: 'SALES', debitMinor: 0, creditMinor: 10.5 },
    ])).toThrow(JournalValidationError);
  });
});
