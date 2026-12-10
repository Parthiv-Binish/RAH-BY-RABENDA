import Link from 'next/link';
import { StoreHeader } from '@/components/storefront';
import { customerIdentityFlowUrl } from '@/lib/customer-identity-flows';

export const metadata = { title: 'Recover your account | RAH BY RABENDA', robots: { index: false, follow: false } };

export default function CustomerRecoveryPage() {
  const recoveryUrl = customerIdentityFlowUrl('recovery');
  return <main className="customer-auth-page">
    <StoreHeader />
    <section className="customer-auth-shell">
      <div className="customer-auth-story">
        <p className="eyebrow">ACCOUNT RECOVERY</p>
        <h1>We’ll help you<br/>get back in.</h1>
        <p>Use the verified email address or mobile number associated with your RAH account.</p>
      </div>
      <div className="customer-auth-card">
        <p className="eyebrow">SECURE RECOVERY</p><h2>Reset your access.</h2>
        <p>Recovery is handled by our identity provider. Follow its verification steps and never share a one-time code with anyone.</p>
        {recoveryUrl ? <a className="customer-auth-submit" href={recoveryUrl}>Continue to account recovery <span>↗</span></a> : <p className="customer-auth-error" role="status">Account recovery is not configured yet. Please contact support for assistance.</p>}
        <p className="customer-auth-privacy">Recovery links and codes expire and should only be used once.</p>
        <Link className="customer-auth-back" href="/login">← Back to sign in</Link>
      </div>
    </section>
  </main>;
}
