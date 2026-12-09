import Link from 'next/link';
export default function TermsPage() {
  return <main className="policy-page"><Link href="/" className="back-link">← RAH BY RABENDA</Link><p className="eyebrow">LEGAL / TERMS</p><h1>Terms of use and sale</h1><p className="policy-draft">DRAFT — NOT APPROVED FOR PUBLICATION. Complete the commercial and legal placeholders and obtain review before taking orders.</p>
    <h2>Seller and scope</h2><p>The seller is <strong>[full legal entity name]</strong>, operating RAH BY RABENDA at <strong>[registered business address]</strong>. These terms apply to purchases made through this website and any linked official sales channel.</p>
    <h2>Products, pricing and availability</h2><p>Product descriptions, size/fit information, images, prices, taxes and stock availability will be shown before order placement. Prices are in INR and the checkout summary will show applicable charges. An order is accepted only when the seller confirms it under the final order process.</p>
    <h2>Orders and payment</h2><p>Payments are processed by the payment provider shown at checkout. We do not request or store your card PIN, CVV or UPI PIN. Cash-on-delivery, if offered, is subject to eligibility and the displayed terms.</p>
    <h2>Delivery, cancellation and returns</h2><p>Delivery estimates, serviceability, cancellation rules, return eligibility, exclusions, pickup charges and refund timelines will be displayed in the <Link href="/shipping-returns">shipping and returns policy</Link> before purchase. Nothing in these terms limits rights that cannot lawfully be excluded.</p>
    <h2>Support and grievances</h2><p>Contact <strong>[support email/phone]</strong>. Grievance contact and escalation details are on the <Link href="/grievance">grievance page</Link>.</p>
    <h2>Governing law and updates</h2><p>Applicable Indian law and competent jurisdiction will be confirmed by legal counsel. Material changes will be versioned and communicated as required.</p>
  </main>;
}
