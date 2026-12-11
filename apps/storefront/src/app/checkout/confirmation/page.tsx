import { StoreHeader } from '@/components/storefront';
import { OrderConfirmationClient } from '@/components/checkout/order-confirmation-client';

export const metadata = { title: 'Order confirmation | RAH BY RABENDA', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function OrderConfirmationPage({ searchParams }: { searchParams: Promise<{ orderId?: string }> }) {
  const { orderId } = await searchParams;
  return <main className="catalogue-page"><StoreHeader />
    <section className="collection-intro"><p className="eyebrow">CHECKOUT</p><h1>Order confirmation</h1><p>Your latest order and payment status.</p></section>
    {orderId ? <OrderConfirmationClient orderId={orderId} /> : <section className="empty-state"><h2>No order reference provided</h2><p>Open your order history to review recent orders.</p><a href="/account/orders">View orders ↗</a></section>}
  </main>;
}
