import Link from 'next/link';
export default function PrivacyPage() {
  return <main className="policy-page">
    <Link href="/" className="back-link">← RAH BY RABENDA</Link>
    <p className="eyebrow">LEGAL / PRIVACY</p><h1>Privacy notice</h1>
    <p className="policy-draft">DRAFT — NOT APPROVED FOR PUBLICATION. Replace all placeholders and confirm the actual data flows with qualified Indian privacy counsel before launch.</p>
    <h2>Who operates this store</h2><p>RAH BY RABENDA is operated by <strong>[full legal entity name]</strong>, at <strong>[registered/principal business address]</strong>. Privacy contact: <strong>[privacy email]</strong>. Grievance contact: <strong>[name/title and contact details]</strong>.</p>
    <h2>Information we process</h2><p>Depending on the services you use, we may process account and contact details, delivery and billing addresses, order and refund records, support messages, authentication/security events, device and usage information, and your privacy and marketing preferences. We do not ask for or store full card numbers, CVV or UPI PIN.</p>
    <h2>Why we use it</h2><ul><li>To provide accounts and customer-requested services.</li><li>To process orders, payments through authorised providers, delivery, returns and refunds.</li><li>To respond to support requests and meet legal obligations.</li><li>To protect accounts, prevent fraud and maintain service reliability.</li><li>To send transaction messages.</li><li>To send promotions only where the required channel-specific permission or other valid legal basis exists.</li></ul>
    <h2>Sharing and retention</h2><p>We share relevant information only with contracted hosting, payment, delivery, support and other service providers as needed, or where legally required. We retain information only for documented purposes and applicable legal obligations. The final notice will include the provider categories, retention schedule and transfer details applicable to the live service.</p>
    <h2>Your choices and rights</h2><p>You can use the privacy-preferences route to review or withdraw optional choices. You may request access to a summary, correction, erasure where applicable, and grievance redressal using the contact details above. Withdrawal does not undo processing already lawfully completed.</p>
    <h2>Children and changes</h2><p>Age and parental-consent safeguards will be implemented before enabling features for children. Material changes will be reflected in a versioned notice and communicated as required by applicable law.</p>
    <p>For cookie choices, visit <Link href="/cookies">Cookie settings and notice</Link>.</p>
  </main>;
}
