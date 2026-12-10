import Link from 'next/link';
import { StoreHeader } from '@/components/storefront';

export const metadata = { title: 'Sign in | RAH BY RABENDA', robots: { index: false, follow: false } };

export default async function CustomerLoginPage({ searchParams }: { searchParams: Promise<{ returnTo?: string; error?: string }> }) {
  const params = await searchParams;
  const returnTo = params.returnTo?.startsWith('/account') || params.returnTo === '/checkout' ? params.returnTo : '/account';
  const signInUrl = '/api/customer/auth/login?returnTo=' + encodeURIComponent(returnTo);
  return <main className="customer-auth-page">
    <StoreHeader />
    <section className="customer-auth-shell">
      <div className="customer-auth-story">
        <p className="eyebrow">WELCOME TO RAH</p>
        <h1>Your everyday,<br/>all in one place.</h1>
        <p>Sign in to keep your orders, delivery addresses and saved pieces together.</p>
        <div className="customer-auth-benefits"><span>01&nbsp; Order updates</span><span>02&nbsp; Saved addresses</span><span>03&nbsp; Your wishlist</span></div>
      </div>
      <div className="customer-auth-card">
        <p className="eyebrow">YOUR ACCOUNT</p><h2>Welcome back.</h2>
        <p>Continue securely with your RAH account.</p>
        {params.error && <p className="customer-auth-error" role="alert">We couldn’t complete sign in. Please try again.</p>}
        <Link className="customer-auth-submit" href={signInUrl}>Continue to sign in <span>↗</span></Link>
        <p className="customer-auth-privacy">Secure sign-in is handled by our identity provider. New-customer registration is available there when enabled for your account.</p>
        <div className="customer-auth-links"><Link href="/register">Create an account</Link><Link href="/forgot-password">Forgot password?</Link></div>\n        <Link className="customer-auth-back" href="/">← Back to shopping</Link>
      </div>
    </section>
  </main>;
}
