import Link from 'next/link';
import { StoreHeader } from '@/components/storefront';
import { customerIdentityFlowUrl } from '@/lib/customer-identity-flows';

export const metadata = { title: 'Create your account | RAH BY RABENDA', robots: { index: false, follow: false } };

export default function CustomerRegisterPage() {
  const signupUrl = customerIdentityFlowUrl('signup');
  return <main className="customer-auth-page">
    <StoreHeader />
    <section className="customer-auth-shell">
      <div className="customer-auth-story">
        <p className="eyebrow">MAKE IT YOURS</p>
        <h1>A better way<br/>to shop RAH.</h1>
        <p>Create one secure account for orders, addresses, wishlists and support.</p>
        <div className="customer-auth-benefits"><span>01&nbsp; One account</span><span>02&nbsp; Order history</span><span>03&nbsp; Faster checkout</span></div>
      </div>
      <div className="customer-auth-card">
        <p className="eyebrow">NEW TO RAH</p><h2>Create your account.</h2>
        <p>Registration is completed by our trusted identity provider. Verify the email address or mobile number you register with.</p>
        {signupUrl ? <a className="customer-auth-submit" href={signupUrl}>Continue to secure registration <span>↗</span></a> : <p className="customer-auth-error" role="status">Online registration is not configured yet. Please try signing in later or contact support.</p>}
        <p className="customer-auth-privacy">Your password and verification codes are handled by the identity provider, not this storefront.</p>
        <Link className="customer-auth-back" href="/login">Already have an account? Sign in</Link>
      </div>
    </section>
  </main>;
}
