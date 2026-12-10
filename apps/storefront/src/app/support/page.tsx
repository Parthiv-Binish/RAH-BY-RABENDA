import { StoreHeader } from '@/components/storefront';
import { CustomerSupportClient } from '@/components/customer/customer-support-client';

export const metadata = { title: 'Customer support | RAH BY RABENDA', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default function CustomerSupportPage() {
  return <main className="catalogue-page"><StoreHeader />
    <section className="collection-intro"><p className="eyebrow">WE ARE HERE TO HELP</p><h1>Customer support</h1><p>Share a concern and keep its reference for future updates.</p></section>
    <CustomerSupportClient />
  </main>;
}
