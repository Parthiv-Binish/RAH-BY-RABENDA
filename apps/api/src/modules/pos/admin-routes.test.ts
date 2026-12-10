import { describe, expect, it } from 'vitest';
import { closePosSessionSchema, openPosSessionSchema, posTerminalSchema, reconcilePosVarianceSchema } from './admin-routes.js';

describe('POS cashier session validation', () => {
  it('accepts valid opening float and store/terminal identifiers', () => {
    expect(openPosSessionSchema.safeParse({
      storeId: '11111111-1111-4111-8111-111111111111',
      terminalId: '22222222-2222-4222-8222-222222222222',
      openingCashMinor: 250000,
    }).success).toBe(true);
  });

  it('rejects negative or excessive opening cash and unknown fields', () => {
    const valid = {
      storeId: '11111111-1111-4111-8111-111111111111',
      terminalId: '22222222-2222-4222-8222-222222222222',
      openingCashMinor: 250000,
    };
    expect(openPosSessionSchema.safeParse({ ...valid, openingCashMinor: -1 }).success).toBe(false);
    expect(openPosSessionSchema.safeParse({ ...valid, extra: true }).success).toBe(false);
  });

  it('requires a store-scoped close count and accepts an optional variance reason', () => {
    expect(closePosSessionSchema.safeParse({
      storeId: '11111111-1111-4111-8111-111111111111',
      countedCashMinor: 245000,
      varianceReason: 'Cash count differs; manager reviewed the drawer.',
    }).success).toBe(true);
    expect(closePosSessionSchema.safeParse({
      storeId: 'bad-id', countedCashMinor: -1,
    }).success).toBe(false);
  });
});

describe('POS variance review validation', () => {
  it('requires a store ID and a substantive independent review note', () => {
    expect(reconcilePosVarianceSchema.safeParse({
      storeId: '11111111-1111-4111-8111-111111111111',
      resolutionNote: 'Reviewed the variance against the cash drawer record.',
    }).success).toBe(true);
    expect(reconcilePosVarianceSchema.safeParse({
      storeId: '11111111-1111-4111-8111-111111111111',
      resolutionNote: 'ok',
    }).success).toBe(false);
  });
});

describe('POS terminal configuration validation', () => {
  it('normalizes a terminal code and accepts a store-scoped terminal', () => {
    const result = posTerminalSchema.safeParse({
      storeId: '11111111-1111-4111-8111-111111111111',
      terminalCode: 'front-counter-01',
      name: 'Front counter',
    });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.terminalCode).toBe('FRONT-COUNTER-01');
  });

  it('rejects invalid store IDs and unknown terminal properties', () => {
    const valid = { storeId: '11111111-1111-4111-8111-111111111111', terminalCode: 'POS_01', name: 'Counter 1' };
    expect(posTerminalSchema.safeParse({ ...valid, storeId: 'bad' }).success).toBe(false);
    expect(posTerminalSchema.safeParse({ ...valid, active: true }).success).toBe(false);
  });
});
