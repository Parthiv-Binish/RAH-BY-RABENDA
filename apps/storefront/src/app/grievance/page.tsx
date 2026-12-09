import Link from 'next/link';
export default function GrievancePage() {
  return <main className="policy-page"><Link href="/" className="back-link">← RAH BY RABENDA</Link><p className="eyebrow">CUSTOMER SUPPORT</p><h1>Grievance redressal</h1><p className="policy-draft">DRAFT — mandatory contact details and statutory timelines must be confirmed by Indian legal counsel before launch.</p>
    <h2>Grievance officer</h2><p>Name: <strong>[full name]</strong><br />Designation: <strong>[designation]</strong><br />Business entity: <strong>[full legal entity name]</strong><br />Postal address: <strong>[complete business address]</strong><br />Email: <strong>[monitored grievance email]</strong><br />Phone: <strong>[business contact number]</strong></p>
    <h2>How to submit a grievance</h2><p>Include your name, contact method, order/reference number if relevant, a clear description and the resolution requested. Do not send passwords, OTPs, card details, CVV, UPI PINs or unnecessary identity documents.</p>
    <h2>Acknowledgement and resolution</h2><p>We will acknowledge and resolve grievances within the timelines applicable to the relevant law and rules. The final published policy will state the verified acknowledgement and resolution timelines and escalation route.</p>
    <p>For personal-data requests, see the <Link href="/privacy-preferences">privacy preferences</Link> page and <Link href="/privacy">privacy notice</Link>.</p>
  </main>;
}
