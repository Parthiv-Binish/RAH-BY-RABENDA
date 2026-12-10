'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

type Order = { id: string; orderNumber: string; orderStatus: string; paymentStatus: string; grandTotalMinor: string; currency: string; createdAt: string };
type OrderDetail = Order & { items: Array<{ id: string; sku: string; productName: string; quantity: number }>; returns: Array<{ returnNumber: string; status: string; reasonCode: string; items: Array<{ orderItemId: string; quantity: number }> }> };
type Envelope<T> = { data?: T; error?: { message?: string } };
type ReturnReason = 'DAMAGED' | 'DEFECTIVE' | 'WRONG_ITEM' | 'NOT_AS_DESCRIBED' | 'SIZE_OR_FIT' | 'OTHER';
const money = (minor: string, currency: string) => new Intl.NumberFormat('en-IN', { style: 'currency', currency }).format(Number(minor) / 100);

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body) headers.set('Content-Type', 'application/json');
  const response = await fetch('/api/customer/' + path, { ...init, headers, cache: 'no-store' });
  const payload = await response.json().catch(() => ({})) as Envelope<T>;
  if (!response.ok) {
    const error = new Error(payload.error?.message ?? 'Returns service is unavailable');
    (error as Error & { status?: number }).status = response.status;
    throw error;
  }
  return payload.data as T;
}

function remaining(itemId: string, quantity: number, returns: OrderDetail['returns']) {
  const used = returns.filter((request) => request.status !== 'REJECTED' && request.status !== 'CANCELLED')
    .flatMap((request) => request.items).filter((item) => item.orderItemId === itemId)
    .reduce((sum, item) => sum + item.quantity, 0);
  return Math.max(0, quantity - used);
}

export function CustomerReturnsClient() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [selected, setSelected] = useState<OrderDetail | null>(null);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [reason, setReason] = useState<ReturnReason>('OTHER');
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [signedOut, setSignedOut] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const idempotencyKey = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    api<Order[]>('orders?limit=50')
      .then((rows) => { if (active) setOrders(rows); })
      .catch((cause) => { if (!active) return; if ((cause as Error & { status?: number }).status === 401) setSignedOut(true); else setError((cause as Error).message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function openOrder(order: Order) {
    setError('');
    try {
      const detail = await api<OrderDetail>(`orders/${order.id}`);
      setSelected(detail);
      setQuantities(Object.fromEntries(detail.items.map((item) => [item.id, remaining(item.id, item.quantity, detail.returns) > 0 ? 1 : 0])));
    } catch (cause) { setError((cause as Error).message); }
  }

  async function submit() {
    if (!selected) return;
    const items = selected.items.map((item) => ({ orderItemId: item.id, quantity: quantities[item.id] ?? 0 })).filter((item) => item.quantity > 0);
    if (!items.length) { setError('Select at least one item quantity.'); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      idempotencyKey.current ??= `return-${crypto.randomUUID()}`;
      const result = await api<{ returnNumber: string; status: string }>(`orders/${selected.id}/returns`, {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey.current },
        body: JSON.stringify({ reason, note: note.trim() || undefined, items }),
      });
      idempotencyKey.current = null;
      setNotice(`Return request ${result.returnNumber} has been submitted for review.`);
      await openOrder({ ...selected });
    } catch (cause) { setError((cause as Error).message); }
    finally { setBusy(false); }
  }

  if (signedOut) return <section className="empty-state"><h2>Sign in to manage returns</h2><Link className="primary-link" href="/api/customer/auth/login?returnTo=%2Faccount%2Freturns">CUSTOMER SIGN IN ↗</Link></section>;

  return <section className="customer-address-layout">
    <div className="customer-address-list">
      <h2>Eligible order history</h2>
      <p>Choose a delivered, paid order to view returnable quantities and previous requests.</p>
      {error && <p className="checkout-error" role="alert">{error}</p>}
      {notice && <p className="checkout-notice" role="status">{notice}</p>}
      {loading ? <p role="status">Loading your orders…</p> : orders.length === 0 ? <div className="empty-state"><h3>No orders found</h3><p>Orders eligible for return will appear here after delivery.</p><Link href="/collections/men">Explore the collection ↗</Link></div> : orders.map((order) => (
        <article className="customer-address-card" key={order.id}>
          <div><strong>{order.orderNumber}</strong><p>{new Date(order.createdAt).toLocaleDateString('en-IN')} · {money(order.grandTotalMinor, order.currency)}</p><small>{order.orderStatus} · {order.paymentStatus}</small></div>
          <button type="button" className="text-button" onClick={() => void openOrder(order)}>Review return</button>
        </article>
      ))}
    </div>
    {selected && <article className="customer-address-form">
      <p className="eyebrow">RETURN REQUEST</p><h2>{selected.orderNumber}</h2>
      <p>{selected.orderStatus} · {selected.paymentStatus}</p>
      {selected.returns.length > 0 && <><h3>Previous requests</h3>{selected.returns.map((entry) => <p key={entry.returnNumber}><strong>{entry.returnNumber}</strong> · {entry.status} · {entry.reasonCode}</p>)}</>}
      {selected.orderStatus !== 'DELIVERED' || !['CAPTURED','PARTIALLY_REFUNDED'].includes(selected.paymentStatus) ? <p className="admin-hint">Returns can only be requested for delivered orders with captured or partially refunded payment. This order is not currently eligible.</p> : <>
        <h3>Select quantities</h3>
        {selected.items.map((item) => {
          const available = remaining(item.id, item.quantity, selected.returns);
          return <label key={item.id}>{item.productName} · {item.sku} — {available} of {item.quantity} available
            <input type="number" min={0} max={available} step={1} value={quantities[item.id] ?? 0}
              onChange={(event) => setQuantities((current) => ({ ...current, [item.id]: Math.min(available, Math.max(0, Number(event.target.value) || 0)) }))}
              disabled={available === 0} />
          </label>;
        })}
        <label>Reason
          <select value={reason} onChange={(event) => setReason(event.target.value as ReturnReason)}>
            <option value="DAMAGED">Damaged</option><option value="DEFECTIVE">Defective</option><option value="WRONG_ITEM">Wrong item</option><option value="NOT_AS_DESCRIBED">Not as described</option><option value="SIZE_OR_FIT">Size or fit</option><option value="OTHER">Other</option>
          </select>
        </label>
        <label>Additional details (optional)
          <textarea value={note} maxLength={500} onChange={(event) => setNote(event.target.value)} rows={3} />
        </label>
        <button type="button" className="primary-link" onClick={() => void submit()} disabled={busy || !selected.items.some((item) => (quantities[item.id] ?? 0) > 0)}>{busy ? 'SUBMITTING…' : 'SUBMIT RETURN REQUEST'}</button>
        <p className="admin-hint">Submitting a request does not approve a return or issue a refund. Staff review eligibility against the published returns policy.</p>
      </>}
      <p><Link href="/account/orders">View full order details ↗</Link></p>
    </article>}
  </section>;
}
