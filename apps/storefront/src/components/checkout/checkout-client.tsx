'use client';

import './checkout.css';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { readBag, writeBag, type BagItem } from '@/lib/storefront-storage';

type Address = {
  id: string; recipientName: string; phone: string; line1: string; line2?: string | null;
  landmark?: string | null; postalCode: string; postOffice: string; city: string; district: string;
  state: string; isDefaultShipping: boolean; isDefaultBilling: boolean;
};
type CartItem = { id: string; variantId: string; quantity: number; unitPriceMinor: number | string | null; productName: string; variantName: string };
type ApiResult<T> = { data?: T; error?: { code?: string; message?: string } };
const money = (minor: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(minor / 100);
const pendingCheckoutStorageKey = 'rah.checkout.pending.v1';
type CartSnapshot = { id: string | null; items: CartItem[]; subtotalMinor: number; currency: string };
type PendingCheckout = { key: string; addressId: string; quote: Record<string, unknown>; cart: CartSnapshot; createdAt: number };
function readPendingCheckout(): PendingCheckout | null {
  try {
    const raw = sessionStorage.getItem(pendingCheckoutStorageKey);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<PendingCheckout>;
    if (typeof value.key !== 'string' || typeof value.addressId !== 'string'
      || !value.quote || typeof value.quote !== 'object' || !value.cart || typeof value.cart !== 'object'
      || typeof value.createdAt !== 'number') return null;
    return value as PendingCheckout;
  } catch { return null; }
}
function writePendingCheckout(value: PendingCheckout): void {
  try { sessionStorage.setItem(pendingCheckoutStorageKey, JSON.stringify(value)); } catch { /* In-memory retry protection remains available. */ }
}
function clearPendingCheckout(): void {
  try { sessionStorage.removeItem(pendingCheckoutStorageKey); } catch { /* Ignore unavailable browser storage. */ }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body) headers.set('Content-Type', 'application/json');
  const response = await fetch(`/api/customer/${path}`, { ...init, headers, cache: 'no-store' });
  const payload = await response.json().catch(() => ({})) as ApiResult<T>;
  if (!response.ok) {
    const error = new Error(payload.error?.message ?? `Request failed (${response.status})`);
    (error as Error & { status?: number; code?: string }).status = response.status;
    if (payload.error?.code !== undefined) (error as Error & { status?: number; code?: string }).code = payload.error.code;
    throw error;
  }
  return payload.data as T;
}

export function CheckoutClient() {
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [addressId, setAddressId] = useState('');
  const [cart, setCart] = useState<{ id: string | null; items: CartItem[]; subtotalMinor: number; currency: string } | null>(null);
  const [quote, setQuote] = useState<Record<string, unknown> | null>(null);
  const [preflight, setPreflight] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const pendingCheckoutRef = useRef<PendingCheckout | null>(null);
  const [notice, setNotice] = useState('');

  const subtotal = useMemo(() => cart?.items.reduce((sum, item) => sum + Number(item.unitPriceMinor ?? 0) * item.quantity, 0) ?? 0, [cart]);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        let serverCart = await request<CartSnapshot>('cart');
        const saved = await request<Address[]>('addresses');
        if (!active) return;
        const pending = readPendingCheckout();
        if (pending) {
          // Reuse the exact quote, body and idempotency key after a lost response or page reload.
          pendingCheckoutRef.current = pending;
          setCart(pending.cart);
          setAddresses(saved);
          setAddressId(pending.addressId);
          setQuote(pending.quote);
          const preview = await request<Record<string, unknown>>('checkout/preflight', {
            method: 'POST', body: JSON.stringify({ shippingAddressId: pending.addressId }),
          });
          if (active) {
            setPreflight(preview);
            setNotice('A previous order submission is awaiting confirmation. Retry Place Order to safely confirm its result, or refresh delivery totals to start a new checkout.');
          }
          return;
        }
        // Import the browser bag only when the authenticated server cart is empty. Never add it twice.
        if (serverCart.items.length === 0) {
          const localBag: BagItem[] = readBag();
          for (const item of localBag) {
            await request(`cart/items/variant/${item.variantId}`, { method: 'PUT', body: JSON.stringify({ quantity: item.quantity }) });
          }
          if (localBag.length) serverCart = await request('cart');
        }
        setCart(serverCart);
        setAddresses(saved);
        setAddressId(saved.find((item) => item.isDefaultShipping)?.id ?? saved[0]?.id ?? '');
        if (serverCart.items.length === 0) setNotice('Your bag is empty. Add something before continuing.');
        if (saved.length === 0) setNotice('Save a delivery address to continue. Your address book is not configured here yet.');
      } catch (cause) {
        if (!active) return;
        const e = cause as Error & { status?: number };
        if (e.status === 401) setNeedsSignIn(true);
        else setError(e.message || 'Could not load checkout.');
      } finally { if (active) setLoading(false); }
    }
    void load();
    return () => { active = false; };
  }, []);

  async function prepareCheckout() {
    if (!addressId) { setError('Choose a saved delivery address first.'); return; }
    setBusy(true); setError(''); setQuote(null); setPreflight(null);
    pendingCheckoutRef.current = null;
    clearPendingCheckout();
    try {
      const shipping = await request<Record<string, unknown>>('checkout/shipping/quote', {
        method: 'POST', body: JSON.stringify({ shippingAddressId: addressId, paymentMode: 'PREPAID' }),
      });
      const preview = await request<Record<string, unknown>>('checkout/preflight', {
        method: 'POST', body: JSON.stringify({ shippingAddressId: addressId }),
      });
      setQuote(shipping); setPreflight(preview);
      setNotice('Shipping quote and checkout validation loaded. Review all totals and blockers before placing the order.');
    } catch (cause) { setError((cause as Error).message); }
    finally { setBusy(false); }
  }

  async function placeOrder() {
    if (!addressId || !quote || !preflight) return;
    setBusy(true); setError('');
    try {
      const quoteId = (quote as { id?: string }).id;
      if (!quoteId) throw new Error('Shipping quote did not return an identifier.');
      let pending = pendingCheckoutRef.current;
      if (!pending || pending.addressId !== addressId || (pending.quote as { id?: string }).id !== quoteId) {
        pending = { key: `web-checkout-${crypto.randomUUID()}`, addressId, quote, cart: cart!, createdAt: Date.now() };
        pendingCheckoutRef.current = pending;
        writePendingCheckout(pending);
      }
      const order = await request<{ orderNumber?: string; id?: string }>('checkout/place-order', {
        method: 'POST',
        headers: { 'Idempotency-Key': pending.key },
        body: JSON.stringify({ shippingAddressId: pending.addressId, shippingQuoteId: quoteId }),
      });
      pendingCheckoutRef.current = null;
      clearPendingCheckout();
      writeBag([]);
      setNotice(`Order placed successfully${order.orderNumber ? ` — ${order.orderNumber}` : ''}. Payment remains unavailable until the business enables a provider.`);
      setCart({ id: null, items: [], subtotalMinor: 0, currency: 'INR' });
      setQuote(null); setPreflight(null);
    } catch (cause) { setError((cause as Error).message); }
    finally { setBusy(false); }
  }

  if (loading) return <section className="cart-content" aria-live="polite"><p>Loading your secure checkout…</p></section>;
  if (needsSignIn) return <section className="empty-state"><h2>Sign in to continue</h2><p>Your saved bag and delivery details are protected by your customer account.</p><Link className="primary-link" href="/api/customer/auth/login?returnTo=%2Fcheckout">CUSTOMER SIGN IN ↗</Link></section>;

  const blockers = Array.isArray((preflight as { blockers?: unknown[] } | null)?.blockers) ? (preflight as { blockers: { code?: string; message?: string }[] }).blockers : [];
  const canPlaceOrder = Boolean(pendingCheckoutRef.current || (quote && preflight && blockers.length === 0 && typeof (preflight as { amountBeforeShippingMinor?: unknown }).amountBeforeShippingMinor === 'number'));
  return <section className="cart-content">
    {error && <p role="alert" className="checkout-error">{error}</p>}
    {notice && <p role="status" className="checkout-notice">{notice}</p>}
    {cart?.items.length ? <div className="checkout-layout">
      <div className="checkout-panel">
        <h2>Delivery address</h2>
        {addresses.length ? <fieldset className="checkout-addresses"><legend className="sr-only">Choose a delivery address</legend>{addresses.map((address) => <label key={address.id} className="checkout-address">
          <input type="radio" name="shipping-address" value={address.id} checked={addressId === address.id} onChange={() => { setAddressId(address.id); setQuote(null); setPreflight(null); pendingCheckoutRef.current = null; clearPendingCheckout(); }} />
          <span><strong>{address.recipientName}</strong><br />{address.line1}{address.line2 ? `, ${address.line2}` : ''}<br />{address.postOffice}, {address.city}, {address.district}, {address.state} — {address.postalCode}<br />{address.phone}</span>
        </label>)}</fieldset> : <p>No saved addresses are available. <Link href="/account/addresses">Add a delivery address</Link> before checkout can proceed.</p>}
        <button className="primary-link" type="button" onClick={prepareCheckout} disabled={busy || !addressId}>{busy ? 'CHECKING…' : 'CHECK DELIVERY & TOTALS'}</button>
      </div>
      <aside className="cart-summary">
        <h2>Order summary</h2>
        {cart.items.map((item) => <p key={item.id}>{item.productName} · {item.variantName} × {item.quantity} <strong>{money(Number(item.unitPriceMinor ?? 0) * item.quantity)}</strong></p>)}
        <p>Merchandise subtotal <strong>{money(subtotal)}</strong></p>
        <small>Final shipping and tax are calculated by the server. Browser-stored prices are never used to create an order.</small>
        {quote && <p>Shipping quote received <strong>{money(Number((quote as { totalShippingDueMinor?: number }).totalShippingDueMinor ?? 0))}</strong></p>}
        {preflight && <div className="checkout-blockers"><h3>Checkout validation</h3>{blockers.length ? <ul>{blockers.map((item, index) => <li key={item.code ?? index}>{item.message}</li>)}</ul> : <p>All preflight checks passed.</p>}</div>}
        <button className="primary-link" type="button" onClick={placeOrder} disabled={busy || !canPlaceOrder || !quote}>{busy ? 'PROCESSING…' : 'PLACE ORDER'}</button>
        <p className="product-note">Order placement is disabled until a payment provider is configured. No payment will be collected on this page.</p>
      </aside>
    </div> : <div className="empty-state"><h2>Your bag is empty.</h2><p>Explore the collection before checking out.</p><Link className="primary-link" href="/collections/men">CONTINUE SHOPPING ↗</Link></div>}
  </section>;
}
