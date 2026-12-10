import { afterEach, describe, expect, it } from 'vitest';
import { customerIdentityFlowUrl } from './customer-identity-flows.js';

const original = {
  issuer: process.env.AUTH_OIDC_ISSUER,
  signup: process.env.AUTH_OIDC_SIGNUP_URL,
  recovery: process.env.AUTH_OIDC_RECOVERY_URL,
};

afterEach(() => {
  if (original.issuer === undefined) delete process.env.AUTH_OIDC_ISSUER;
  else process.env.AUTH_OIDC_ISSUER = original.issuer;
  if (original.signup === undefined) delete process.env.AUTH_OIDC_SIGNUP_URL;
  else process.env.AUTH_OIDC_SIGNUP_URL = original.signup;
  if (original.recovery === undefined) delete process.env.AUTH_OIDC_RECOVERY_URL;
  else process.env.AUTH_OIDC_RECOVERY_URL = original.recovery;
});

describe('provider-hosted customer identity flows', () => {
  it('accepts explicitly configured HTTPS URLs on the OIDC issuer origin', () => {
    process.env.AUTH_OIDC_ISSUER = 'https://identity.example.com';
    process.env.AUTH_OIDC_SIGNUP_URL = 'https://identity.example.com/register';
    process.env.AUTH_OIDC_RECOVERY_URL = 'https://identity.example.com/recover';
    expect(customerIdentityFlowUrl('signup')).toBe('https://identity.example.com/register');
    expect(customerIdentityFlowUrl('recovery')).toBe('https://identity.example.com/recover');
  });

  it('fails closed when flow URLs are absent or use another origin', () => {
    process.env.AUTH_OIDC_ISSUER = 'https://identity.example.com';
    delete process.env.AUTH_OIDC_SIGNUP_URL;
    process.env.AUTH_OIDC_RECOVERY_URL = 'https://attacker.example/recover';
    expect(customerIdentityFlowUrl('signup')).toBeNull();
    expect(customerIdentityFlowUrl('recovery')).toBeNull();
  });

  it('rejects insecure, credential-bearing and fragment URLs', () => {
    process.env.AUTH_OIDC_ISSUER = 'https://identity.example.com';
    process.env.AUTH_OIDC_SIGNUP_URL = 'http://identity.example.com/register';
    expect(customerIdentityFlowUrl('signup')).toBeNull();
    process.env.AUTH_OIDC_SIGNUP_URL = 'https://user:pass@identity.example.com/register';
    expect(customerIdentityFlowUrl('signup')).toBeNull();
    process.env.AUTH_OIDC_SIGNUP_URL = 'https://identity.example.com/register#token';
    expect(customerIdentityFlowUrl('signup')).toBeNull();
  });
});
