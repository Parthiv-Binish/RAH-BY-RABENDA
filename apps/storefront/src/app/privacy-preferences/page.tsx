import Link from 'next/link';
import { PrivacyPreferencesClient } from '@/components/privacy-preferences-client';

export const metadata = { title: 'Privacy preferences | RAH BY RABENDA', robots: { index: false, follow: false } };
export default function PrivacyPreferencesPage() {
  return <main className="policy-page">
    <Link href="/" className="back-link">← RAH BY RABENDA</Link>
    <p className="eyebrow">YOUR PRIVACY</p><h1>Privacy preferences</h1>
    <p>Cookie choices can be changed at any time using the Cookie settings control. Account-linked marketing choices are managed separately by purpose and channel.</p>
    <PrivacyPreferencesClient />
    <p>For questions that cannot be submitted through your account, use the contact details in the privacy notice once the business publishes its verified privacy contact.</p>
    <Link href="/privacy">Read the privacy notice</Link>
  </main>;
}
