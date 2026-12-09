import Link from 'next/link';
export default function CartPage() {
  return <main className="not-found">
    <p className="eyebrow">YOUR BAG</p>
    <h1>Your everyday edit starts here.</h1>
    <p className="product-note">Cart APIs are in place. Customer sign-in and checkout are still being connected, so bag contents are not shown yet.</p>
    <Link href="/collections/men" className="primary-link">Continue shopping <span aria-hidden="true">↗</span></Link>
  </main>;
}
