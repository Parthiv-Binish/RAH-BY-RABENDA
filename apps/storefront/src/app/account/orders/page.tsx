import { StoreHeader } from '@/components/storefront';
import { CustomerOrdersClient } from '@/components/customer/customer-orders-client';

export const metadata = { title: 'Your orders | RAH BY RABENDA', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default function CustomerOrdersPage() {
  return <main className="catalogue-page"><StoreHeader />
    <section className="collection-intro"><p className="eyebrow">YOUR ACCOUNT</p><h1>Your orders</h1><p>Order history and fulfilment updates, in one place.</p></section>
    <CustomerOrdersClient />
  </main>;
}
