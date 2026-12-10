'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import './customer.css';

type Order = { id: string; orderNumber: string; orderStatus: string; paymentStatus: string; grandTotalMinor: string; currency: string; createdAt: string; shipmentStatus?: string | null; trackingNumber?: string | null };
type Detail = Order & { subtotalMinor: string; taxMinor: string; shippingMinor: string; shippingTaxMinor: string; items: Array<{ id: string; sku: string; productName: string; quantity: number; unitPriceMinor: string; lineTotalMinor: string; variantSnapshot: Record<string, unknown> }>; cancellation?: { status: string; reasonCode: string } | null; timeline: Array<{ type: string; fromStatus: string | null; toStatus: string | null; createdAt: string }>; addresses: Array<{ kind: string; address: Record<string, unknown> }>; returns: Array<{ returnNumber: string; status: string; reasonCode: string }> };
type Envelope<T> = { data?: T; nextCursor?: string | null; error?: { message?: string } };
const money = (minor: string, currency = 'INR') => new Intl.NumberFormat('en-IN', { style: 'currency', currency }).format(Number(minor) / 100);

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body) headers.set('Content-Type', 'application/json');
  const response = await fetch('/api/customer/' + path, { ...init, headers, cache: 'no-store' });
  const payload = await response.json().catch(() => ({})) as Envelope<T>;
  if (!response.ok) { const error = new Error(payload.error?.message ?? 'Orders are unavailable'); (error as Error & { status?: number }).status = response.status; throw error; }
  return payload.data as T;
}

export function CustomerOrdersClient() {
  const [items, setItems] = useState<Order[]>([]);
  const [selected, setSelected] = useState<Detail | null>(null);
  const [error, setError] = useState('');
  const [signedOut, setSignedOut] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [cancelReason, setCancelReason] = useState('CHANGE_OF_MIND');
  const [returnReason, setReturnReason] = useState('OTHER');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    void api<Order[]>('orders?limit=50').then((rows) => { if (active) setItems(rows); })
      .catch((cause) => { if (!active) return; if ((cause as Error & { status?: number }).status === 401) setSignedOut(true); else setError((cause as Error).message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function open(id: string) {
    setError('');
    try { setSelected(await api<Detail>(`orders/${id}`)); }
    catch (cause) { setError((cause as Error).message); }
  }

  async function submitCancellation() {
    if (!selected) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await api<{ message: string }>(`orders/${selected.id}/cancel-request`, { method: 'POST', headers: { 'Idempotency-Key': `cancel-${crypto.randomUUID()}` }, body: JSON.stringify({ reason: cancelReason }) });
      setNotice(result.message); await open(selected.id);
    } catch (cause) { setError((cause as Error).message); }
    finally { setBusy(false); }
  }

  async function submitReturn() {
    if (!selected || !selected.items.length) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await api<{ returnNumber: string }>(`orders/${selected.id}/returns`, { method: 'POST', headers: { 'Idempotency-Key': `return-${crypto.randomUUID()}` }, body: JSON.stringify({ reason: returnReason, items: selected.items.map((item) => ({ orderItemId: item.id, quantity: 1 })) }) });
      setNotice(`Return request received: ${result.returnNumber}`); await open(selected.id);
    } catch (cause) { setError((cause as Error).message); }
    finally { setBusy(false); }
  }

  if (signedOut) return <section className="empty-state"><h2>Sign in to view your orders</h2><Link className="primary-link" href="/api/customer/auth/login?returnTo=%2Faccount%2Forders">CUSTOMER SIGN IN ↗</Link></section>;
  return <section className="customer-address-layout">
    <div className="customer-address-list"><h2>Order history</h2>{error && <p className="checkout-error" role="alert">{error}</p>}{notice && <p className="checkout-notice" role="status">{notice}</p>}{loading ? <p>Loading your orders…</p> : items.length === 0 ? <div className="empty-state"><h3>No orders yet</h3><p>Your next everyday favourite is waiting to be discovered.</p><Link href="/collections/men">Explore the collection ↗</Link></div> : items.map((item) => <article className="customer-address-card" key={item.id}>
      <div><strong>{item.orderNumber}</strong><p>{new Date(item.createdAt).toLocaleDateString('en-IN')} · {money(item.grandTotalMinor, item.currency)}</p><small>{item.orderStatus} · {item.paymentStatus}{item.shipmentStatus ? ` · ${item.shipmentStatus}` : ''}</small></div>
      <button type="button" className="text-button" onClick={() => void open(item.id)}>View order</button>
    </article>)}</div>
    {selected && <article className="customer-address-form"><h2>{selected.orderNumber}</h2><p>{selected.orderStatus} · {selected.paymentStatus}</p>
      <h3>Items</h3>{selected.items.map((item, index) => <p key={index}>{item.productName} ({item.sku}) × {item.quantity} <strong>{money(item.lineTotalMinor)}</strong></p>)}
      <p>Subtotal <strong>{money(selected.subtotalMinor)}</strong></p><p>Tax <strong>{money(selected.taxMinor)}</strong></p><p>Shipping <strong>{money(selected.shippingMinor)}</strong></p><p>Shipping tax <strong>{money(selected.shippingTaxMinor)}</strong></p><p>Total <strong>{money(selected.grandTotalMinor)}</strong></p>
      <h3>Order timeline</h3><ol>{selected.timeline.map((event, index) => <li key={index}>{event.type} · {new Date(event.createdAt).toLocaleString('en-IN')}</li>)}</ol>
      {selected.trackingNumber && <p>Tracking reference: {selected.trackingNumber}</p>}
      {selected.orderStatus !== 'CANCELLED' && selected.orderStatus !== 'CANCEL_REQUESTED' && !['DELIVERED','RETURNED'].includes(selected.orderStatus) && <div><label>Cancellation reason<select value={cancelReason} onChange={(e) => setCancelReason(e.target.value)}><option value="CHANGE_OF_MIND">Changed my mind</option><option value="WRONG_ITEM">Wrong item</option><option value="DUPLICATE_ORDER">Duplicate order</option><option value="DELIVERY_TIMELINE">Delivery timeline</option><option value="OTHER">Other</option></select></label><button type="button" className="admin-secondary-button" onClick={() => void submitCancellation()} disabled={busy}>Request cancellation</button></div>}
      {selected.orderStatus === 'DELIVERED' && ['CAPTURED','PARTIALLY_REFUNDED'].includes(selected.paymentStatus) && <div><label>Return reason<select value={returnReason} onChange={(e) => setReturnReason(e.target.value)}><option value="DAMAGED">Damaged</option><option value="DEFECTIVE">Defective</option><option value="WRONG_ITEM">Wrong item</option><option value="NOT_AS_DESCRIBED">Not as described</option><option value="SIZE_OR_FIT">Size or fit</option><option value="OTHER">Other</option></select></label><button type="button" className="admin-secondary-button" onClick={() => void submitReturn()} disabled={busy}>Request return (one of each item)</button></div>}
      <button type="button" className="admin-secondary-button" onClick={() => window.print()}>Print order summary</button>
    </article>}
  </section>;
}
