import 'server-only';

export type CustomerIdentityFlow = 'signup' | 'recovery';

/**
 * Returns a provider-hosted customer lifecycle URL only when it is explicitly
 * configured and hosted on the same HTTPS origin as the trusted OIDC issuer.
 * The app never collects or stores raw passwords or OTPs itself.
 */
export function customerIdentityFlowUrl(flow: CustomerIdentityFlow): string | null {
  const issuerValue = process.env.AUTH_OIDC_ISSUER;
  const targetValue = flow === 'signup'
    ? process.env.AUTH_OIDC_SIGNUP_URL
    : process.env.AUTH_OIDC_RECOVERY_URL;
  if (!issuerValue || !targetValue) return null;

  try {
    const issuer = new URL(issuerValue);
    const target = new URL(targetValue);
    if (issuer.protocol !== 'https:' || target.protocol !== 'https:') return null;
    if (issuer.origin !== target.origin || target.username || target.password) return null;
    if (target.hash) return null;
    return target.toString();
  } catch {
    return null;
  }
}
