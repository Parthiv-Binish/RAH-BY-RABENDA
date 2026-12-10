import { StoreHeader } from '@/components/storefront';
import { CheckoutClient } from '@/components/checkout/checkout-client';

export const metadata = { title: 'Checkout | RAH BY RABENDA', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default function CheckoutPage() {
  return <main className="catalogue-page">
    <StoreHeader />
    <section className="collection-intro">
      <p className="eyebrow">A CONSIDERED CHECKOUT</p>
      <h1>Delivery details</h1>
      <p>Review your bag, choose a saved delivery address and confirm your order.</p>
    </section>
    <CheckoutClient />
  </main>;
}
