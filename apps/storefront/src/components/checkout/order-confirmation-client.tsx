'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

type Order = {
  id: string; orderNumber: string; orderStatus: string; paymentStatus: string;
  grandTotalMinor: string; currency: string; createdAt: string;
  items: Array<{ id: string; productName: string; sku: string; quantity: number; lineTotalMinor: string }>;
  timeline: Array<{ type: string; createdAt: string }>;
};
type Envelope<T> = { data?: T; error?: { message?: string } };
const money = (minor: string, currency: string) => new Intl.NumberFormat('en-IN', { style: 'currency', currency }).format(Number(minor) / 100);

export function OrderConfirmationClient({ orderId }: { orderId: string }) {
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    fetch(`/api/customer/orders/${encodeURIComponent(orderId)}`, { cache: 'no-store' })
      .then(async (response) => {
        const payload = await response.json().catch(() => ({})) as Envelope<Order>;
        if (!response.ok) throw new Error(payload.error?.message ?? 'Order details are not available.');
        return payload.data as Order;
      })
      .then((value) => { if (active) setOrder(value); })
      .catch((cause) => { if (active) setError((cause as Error).message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [orderId]);

  if (loading) return <section className="empty-state" aria-live="polite"><p>Checking your order status…</p></section>;
  if (error || !order) return <section className="empty-state"><h1>We could not load this order</h1><p role="alert">{error || 'Order not found.'}</p><Link className="primary-link" href="/account/orders">VIEW YOUR ORDERS ↗</Link></section>;

  const paymentPending = !['CAPTURED','PARTIALLY_REFUNDED','REFUNDED'].includes(order.paymentStatus);
  return <section className="cart-content">
    <div className="empty-state">
      <p className="eyebrow">RAH BY RABENDA · ORDER UPDATE</p>
      <h1>{paymentPending ? 'Your order is created' : 'Thank you for your order'}</h1>
      <p>{paymentPending ? 'Your order is recorded, but payment is not yet confirmed. Check the payment status before assuming the order is paid.' : 'Your payment has been captured. We will keep your order status updated as it moves through fulfilment.'}</p>
      <p><strong>Order reference: {order.orderNumber}</strong></p>
      <p>Order status: <strong>{order.orderStatus}</strong></p>
      <p>Payment status: <strong>{order.paymentStatus}</strong></p>
      <h2>Total {money(order.grandTotalMinor, order.currency)}</h2>
    </div>
    <section className="checkout-panel">
      <h2>Order summary</h2>
      {order.items.map((item) => <p key={item.id}>{item.productName} · {item.sku} × {item.quantity} <strong>{money(item.lineTotalMinor, order.currency)}</strong></p>)}
      <h3>Latest updates</h3>
      {order.timeline.length ? <ol>{order.timeline.map((event, index) => <li key={index}>{event.type.replaceAll('_',' ')} · {new Date(event.createdAt).toLocaleString('en-IN')}</li>)}</ol> : <p>Order timeline will appear here when events are recorded.</p>}
      <div className="checkout-actions"><Link className="primary-link" href="/account/orders">VIEW ORDER HISTORY ↗</Link><Link href="/collections/men">CONTINUE SHOPPING ↗</Link></div>
    </section>
    {paymentPending && <p className="admin-hint">Do not retry payment by placing a duplicate order. Use the payment status shown in your account or contact support if the provider has debited your account but this status has not updated.</p>}
  </section>;
}
