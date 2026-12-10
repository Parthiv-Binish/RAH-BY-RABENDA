import Link from 'next/link';

export const metadata = {
  title: 'Size & fit guide | RAH BY RABENDA',
  description: 'How to take accurate body measurements and choose a comfortable fit.',
};

const measurements = [
  { name: 'Chest / bust', instruction: 'Wrap the tape around the fullest part of your chest or bust, keeping it level and comfortably snug.' },
  { name: 'Waist', instruction: 'Measure around your natural waist, usually the narrowest part of your torso. Do not pull the tape tight.' },
  { name: 'Hips', instruction: 'Stand with feet together and measure around the fullest part of your hips.' },
  { name: 'Shoulder', instruction: 'Measure from the end of one shoulder to the other across the back.' },
  { name: 'Inseam', instruction: 'Measure from the top of the inside leg to the ankle, or compare with a well-fitting garment.' },
];

export default function SizeGuidePage() {
  return <main className="policy-page">
    <Link href="/" className="back-link">← RAH BY RABENDA</Link>
    <p className="eyebrow">HELPFUL DETAILS</p>
    <h1>Size & fit guide</h1>
    <p>Use this guide to take consistent measurements before choosing a size. Fit can vary by product, fabric and intended silhouette, so always use the size information shown on the individual product when it is available.</p>
    <h2>How to measure</h2>
    <ol>
      <li>Use a soft measuring tape and measure over light clothing.</li>
      <li>Keep the tape level and comfortably snug; do not pull it tight.</li>
      <li>Stand naturally and ask someone to help with back and shoulder measurements.</li>
      <li>Record measurements in centimetres and compare them with the product's own chart.</li>
    </ol>
    <div className="admin-table-wrap">
      <table>
        <thead><tr><th>Measurement</th><th>How to measure</th></tr></thead>
        <tbody>{measurements.map((item) => <tr key={item.name}><th scope="row">{item.name}</th><td>{item.instruction}</td></tr>)}</tbody>
      </table>
    </div>
    <h2>Choosing between sizes</h2>
    <p>If your measurements fall between two sizes, consider the fit you prefer and the garment's fabric and cut. For a close fit, the smaller option may feel more fitted; for ease of movement or a relaxed silhouette, the larger option may be more comfortable. This is general guidance, not a substitute for a product-specific chart.</p>
    <h2>Need help?</h2>
    <p>For product-specific fit questions, contact our <Link href="/support">customer support team</Link> and include the product name or link. Please do not rely on a generic chart where a product-specific measurement chart is provided.</p>
    <p className="admin-hint">Product-specific size charts are not yet published for every catalogue item. We do not invent size conversions or measurements where verified product data is unavailable.</p>
  </main>;
}
