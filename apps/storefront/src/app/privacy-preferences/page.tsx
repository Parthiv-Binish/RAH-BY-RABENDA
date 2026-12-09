import Link from 'next/link';
export default function PrivacyPreferencesPage() {
  return <main className="policy-page">
    <Link href="/" className="back-link">← RAH BY RABENDA</Link>
    <p className="eyebrow">YOUR PRIVACY</p><h1>Privacy preferences</h1>
    <p>Cookie choices can be changed at any time using the Cookie settings control on this page.</p>
    <p>Account-linked marketing preferences are recorded separately by purpose and channel. Customer sign-in and identity-provider configuration are still being completed; until then, promotional messaging is not enabled.</p>
    <p>To request access, correction, erasure where applicable, or grievance support, contact <strong>[privacy email]</strong>. Replace this placeholder with the monitored business contact before launch.</p>
    <Link href="/cookies">Manage cookie choices</Link>
  </main>;
}
