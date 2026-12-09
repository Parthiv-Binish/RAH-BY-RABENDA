import Link from 'next/link';
export default function CookiesPage() {
  return <main className="policy-page">
    <Link href="/" className="back-link">← RAH BY RABENDA</Link>
    <p className="eyebrow">LEGAL / COOKIES</p><h1>Cookie notice</h1>
    <p className="policy-draft">DRAFT — final publication requires a production cookie scan and legal review. Current optional trackers are not installed.</p>
    <h2>Strictly necessary</h2><p>These support security, core site functions and remembering your privacy choice. Necessary cookies are always enabled where genuinely required.</p>
    <h2>Optional categories</h2><ul><li><strong>Analytics:</strong> understand site performance and usage.</li><li><strong>Personalization:</strong> remember optional preferences.</li><li><strong>Marketing:</strong> measure and tailor promotional content.</li></ul>
    <p>All optional categories start off. You can reject optional cookies and continue using the store. We do not load optional analytics or advertising scripts before a relevant affirmative choice. The current site does not yet load third-party analytics or advertising trackers.</p>
    <p>Use the persistent Cookie settings control to change or withdraw your choice at any time. Your browser stores the preference and the server records an append-only consent event when available.</p>
    <p><Link href="/privacy">Read the privacy notice</Link>.</p>
  </main>;
}
