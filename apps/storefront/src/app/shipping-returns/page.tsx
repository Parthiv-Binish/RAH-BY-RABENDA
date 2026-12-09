import Link from 'next/link';
export default function ShippingReturnsPage() {
  return <main className="policy-page"><Link href="/" className="back-link">← RAH BY RABENDA</Link><p className="eyebrow">CUSTOMER CARE</p><h1>Shipping, returns and refunds</h1><p className="policy-draft">DRAFT — operational policy values below are placeholders. Do not accept orders until the business owner and legal/finance reviewers approve them.</p>
    <h2>Shipping coverage and timelines</h2><p>Delivery is available only to serviceable PIN codes confirmed at checkout. Estimated dispatch: <strong>[X business days]</strong>. Estimated delivery: <strong>[X–Y business days by service area]</strong>. These are estimates and may change due to courier or force-majeure events.</p>
    <h2>Shipping charges</h2><p>Shipping fees, free-shipping thresholds and any COD fee will be shown before payment. No undisclosed charge will be added after order confirmation.</p>
    <h2>Cancellation</h2><p>Cancellation eligibility and the last point at which an order can be cancelled: <strong>[define by fulfilment status]</strong>. Contact <strong>[support channel]</strong> for urgent order changes.</p>
    <h2>Returns and exchanges</h2><p>Return window: <strong>[X days from delivery]</strong>. Eligible conditions: <strong>[unused/unwashed/original tags and packaging etc.]</strong>. Exclusions: <strong>[list only lawful, clearly disclosed exclusions]</strong>. Exchange availability and pickup/drop-off methods: <strong>[define]</strong>.</p>
    <h2>Refunds</h2><p>Refunds are initiated after return receipt and inspection where applicable. Expected processing time: <strong>[X business days]</strong>, subject to payment-provider and bank processing. COD refunds require a verified method; do not send payment credentials or PINs to support.</p>
    <h2>Damaged, wrong or missing items</h2><p>Report an issue within <strong>[X days]</strong> using <strong>[support email/phone]</strong> with the order number and relevant photos. Do not include payment-card details or identity documents.</p>
    <p>See <Link href="/terms">Terms of sale</Link> and <Link href="/grievance">Grievance redressal</Link>.</p>
  </main>;
}
