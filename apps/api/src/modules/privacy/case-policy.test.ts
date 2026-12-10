import { describe, expect, it } from 'vitest';
import { privacyCaseTransitionBlocker } from './case-policy.js';

const base = {
  requestType: 'ACCESS' as const,
  currentStatus: 'RECEIVED' as const,
  nextStatus: 'IN_PROGRESS' as const,
  verificationStatus: 'VERIFIED' as const,
  assignedTo: 'staff-1',
  hasCompletedDeletionJob: false,
};

describe('privacy case transition policy', () => {
  it('requires identity verification and an assignee before work starts', () => {
    expect(privacyCaseTransitionBlocker({ ...base, verificationStatus: 'PENDING' })).toMatch(/Verify the requester/);
    expect(privacyCaseTransitionBlocker({ ...base, assignedTo: null })).toMatch(/Assign the case/);
    expect(privacyCaseTransitionBlocker(base)).toBeNull();
  });

  it('requires a completed non-dry-run deletion job before erasure closure', () => {
    expect(privacyCaseTransitionBlocker({ ...base, requestType: 'ERASURE', currentStatus: 'IN_PROGRESS', nextStatus: 'COMPLETED' })).toMatch(/non-dry-run deletion job/);
    expect(privacyCaseTransitionBlocker({ ...base, requestType: 'ERASURE', currentStatus: 'IN_PROGRESS', nextStatus: 'COMPLETED', hasCompletedDeletionJob: true })).toBeNull();
  });

  it('does not permit mutation of terminal cases', () => {
    expect(privacyCaseTransitionBlocker({ ...base, currentStatus: 'COMPLETED' })).toMatch(/closed privacy request/);
  });
});
