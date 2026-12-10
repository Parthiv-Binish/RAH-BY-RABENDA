import { StoreHeader } from '@/components/storefront';
import { CustomerAddressesClient } from '@/components/customer/customer-addresses-client';

export const metadata = { title: 'Your addresses | RAH BY RABENDA', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default function CustomerAddressesPage() {
  return <main className="catalogue-page">
    <StoreHeader />
    <section className="collection-intro"><p className="eyebrow">YOUR ACCOUNT</p><h1>Delivery addresses</h1><p>Manage the places where your RAH pieces can find you.</p></section>
    <CustomerAddressesClient />
  </main>;
}
