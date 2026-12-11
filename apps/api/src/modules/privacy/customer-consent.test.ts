import { describe, expect, it } from 'vitest';
import { isConsentPolicyVersionCurrent } from './customer-consent.js';

describe('approved customer consent notice version', () => {
  it('allows writes only for the exact configured notice version', () => {
    expect(isConsentPolicyVersionCurrent('privacy-2026-12-v1', 'privacy-2026-12-v1')).toBe(true);
    expect(isConsentPolicyVersionCurrent('privacy-2026-12-v1', 'privacy-2026-12-v2')).toBe(false);
  });

  it('fails closed when no approved version is configured', () => {
    expect(isConsentPolicyVersionCurrent('draft-v1', undefined)).toBe(false);
    expect(isConsentPolicyVersionCurrent('draft-v1', '   ')).toBe(false);
  });

  it('does not accept whitespace variants as a different policy version', () => {
    expect(isConsentPolicyVersionCurrent('privacy-2026-12-v1 ', 'privacy-2026-12-v1')).toBe(false);
  });
});
