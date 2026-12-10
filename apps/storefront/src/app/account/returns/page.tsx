import { StoreHeader } from '@/components/storefront';
import { CustomerReturnsClient } from '@/components/customer/customer-returns-client';

export const metadata = { title: 'Returns & exchanges | RAH BY RABENDA', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default function CustomerReturnsPage() {
  return <main className="catalogue-page"><StoreHeader />
    <section className="collection-intro"><p className="eyebrow">YOUR ACCOUNT</p><h1>Returns & exchanges</h1><p>Review return eligibility, request item quantities and track previous requests.</p></section>
    <CustomerReturnsClient />
  </main>;
}
