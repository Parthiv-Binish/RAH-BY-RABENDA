import { describe, expect, it } from 'vitest';
import { canTransitionOrder } from './state-machine.js';

describe('order state machine', () => {
  it('allows forward fulfilment transitions', () => {
    expect(canTransitionOrder('PLACED', 'CONFIRMED')).toBe(true);
    expect(canTransitionOrder('CONFIRMED', 'PROCESSING')).toBe(true);
    expect(canTransitionOrder('PROCESSING', 'PACKED')).toBe(true);
    expect(canTransitionOrder('PACKED', 'SHIPPED')).toBe(true);
    expect(canTransitionOrder('SHIPPED', 'OUT_FOR_DELIVERY')).toBe(true);
    expect(canTransitionOrder('OUT_FOR_DELIVERY', 'DELIVERED')).toBe(true);
  });

  it('allows controlled cancellation and exception handling', () => {
    expect(canTransitionOrder('PLACED', 'CANCEL_REQUESTED')).toBe(true);
    expect(canTransitionOrder('CANCEL_REQUESTED', 'CANCELLED')).toBe(true);
    expect(canTransitionOrder('SHIPPED', 'DELIVERY_FAILED')).toBe(true);
    expect(canTransitionOrder('DELIVERY_FAILED', 'RTO_INITIATED')).toBe(true);
    expect(canTransitionOrder('RTO_INITIATED', 'RTO_RECEIVED')).toBe(true);
  });

  it('restores the original fulfilment state when a cancellation request is rejected', () => {
    expect(canTransitionOrder('CANCEL_REQUESTED', 'PLACED')).toBe(true);
    expect(canTransitionOrder('CANCEL_REQUESTED', 'CONFIRMED')).toBe(true);
    expect(canTransitionOrder('CANCEL_REQUESTED', 'PROCESSING')).toBe(true);
    expect(canTransitionOrder('CANCEL_REQUESTED', 'PACKED')).toBe(true);
  });

  it('rejects skipped, reversed and terminal-state transitions', () => {
    expect(canTransitionOrder('PLACED', 'SHIPPED')).toBe(false);
    expect(canTransitionOrder('DELIVERED', 'CANCELLED')).toBe(false);
    expect(canTransitionOrder('CANCELLED', 'CONFIRMED')).toBe(false);
    expect(canTransitionOrder('RTO_RECEIVED', 'DELIVERED')).toBe(false);
  });
});
