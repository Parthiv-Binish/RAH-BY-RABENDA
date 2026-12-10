export type PrivacyRequestType = 'ACCESS' | 'CORRECTION' | 'ERASURE' | 'CONSENT_WITHDRAWAL' | 'GRIEVANCE' | 'NOMINATION';
export type PrivacyRequestStatus = 'RECEIVED' | 'VERIFICATION_REQUIRED' | 'IN_PROGRESS' | 'COMPLETED' | 'REJECTED' | 'CANCELLED';

export function privacyCaseTransitionBlocker(input: {
  requestType: PrivacyRequestType;
  currentStatus: PrivacyRequestStatus;
  nextStatus: PrivacyRequestStatus;
  verificationStatus: 'PENDING' | 'VERIFIED' | 'FAILED' | 'NOT_REQUIRED';
  assignedTo: string | null;
  hasCompletedDeletionJob: boolean;
}): string | null {
  const terminal = ['COMPLETED', 'REJECTED', 'CANCELLED'];
  if (terminal.includes(input.currentStatus)) return 'A closed privacy request cannot be changed';
  if (input.nextStatus === 'IN_PROGRESS') {
    if (input.verificationStatus !== 'VERIFIED') return 'Verify the requester before starting case work';
    if (!input.assignedTo) return 'Assign the case to an active staff member before starting work';
    if (input.currentStatus === 'IN_PROGRESS') return 'The case is already in progress';
  }
  if (input.nextStatus === 'COMPLETED') {
    if (input.currentStatus !== 'IN_PROGRESS') return 'Only an in-progress case can be completed';
    if (input.verificationStatus !== 'VERIFIED') return 'A verified requester is required before completion';
    if (!input.assignedTo) return 'An assigned case owner is required before completion';
    if (input.requestType === 'ERASURE' && !input.hasCompletedDeletionJob) {
      return 'Erasure cannot be completed until a non-dry-run deletion job is verified as completed';
    }
  }
  if (input.nextStatus === 'REJECTED' || input.nextStatus === 'CANCELLED') {
    if (input.currentStatus === 'COMPLETED') return 'A completed case cannot be reopened or cancelled';
  }
  if (!['IN_PROGRESS', 'COMPLETED', 'REJECTED', 'CANCELLED'].includes(input.nextStatus)) return 'Unsupported privacy case transition';
  return null;
}
