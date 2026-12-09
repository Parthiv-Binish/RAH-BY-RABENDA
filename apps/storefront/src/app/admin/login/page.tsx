import Link from 'next/link';
export const metadata = { title: 'Staff sign in | RAH BY RABENDA', robots: { index: false, follow: false } };

export default async function AdminLoginPage({ searchParams }: { searchParams: Promise<{ error?: string; signed_out?: string }> }) {
  const { error, signed_out } = await searchParams;
  const message = signed_out ? 'You have signed out of the staff workspace.' : error === 'auth_not_configured'
    ? 'Staff sign-in is not configured yet. Add the OIDC settings before enabling admin access.'
    : error === 'oidc_unavailable'
      ? 'The identity provider is temporarily unavailable. Try again shortly.'
      : error
        ? 'Sign-in could not be completed. Check your identity provider and MFA settings.'
        : null;
  return <main className="admin-login-page">
    <section className="admin-login-card">
      <p className="eyebrow">RAH BY RABENDA / STAFF</p>
      <h1>Staff sign in</h1>
      <p>Use your organisation identity account. Staff actions require multi-factor authentication and assigned catalogue permissions.</p>
      {message && <p className="admin-error" role="alert">{message}</p>}
      <Link className="primary-link" href="/api/auth/login?returnTo=%2Fadmin%2Fcatalogue">Continue with secure sign in</Link>
      <Link className="admin-back-link" href="/">Back to storefront</Link>
    </section>
  </main>;
}
