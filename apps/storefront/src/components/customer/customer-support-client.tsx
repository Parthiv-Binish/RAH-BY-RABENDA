'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import './customer.css';

type Ticket = { id: string; ticketNumber: string; subject: string; category: string; priority: string; status: string; receivedAt: string; acknowledgementDueAt: string; resolutionDueAt: string };
type Envelope<T> = { data?: T; error?: { message?: string } };
async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body) headers.set('Content-Type', 'application/json');
  const response = await fetch('/api/customer/' + path, { ...init, headers, cache: 'no-store' });
  const payload = await response.json().catch(() => ({})) as Envelope<T>;
  if (!response.ok) { const error = new Error(payload.error?.message ?? 'Support is unavailable'); (error as Error & { status?: number }).status = response.status; throw error; }
  return payload.data as T;
}

export function CustomerSupportClient() {
  const [items, setItems] = useState<Ticket[]>([]);
  const [form, setForm] = useState({ subject: '', category: 'OTHER', message: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [signedOut, setSignedOut] = useState(false);
  const load = useCallback(async () => {
    try { setItems(await api<Ticket[]>('support/tickets?limit=50')); }
    catch (cause) { if ((cause as Error & { status?: number }).status === 401) setSignedOut(true); else setError((cause as Error).message); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      const response = await api<{ ticketNumber: string }>('support/tickets', {
        method: 'POST', headers: { 'Idempotency-Key': `support-${crypto.randomUUID()}` },
        body: JSON.stringify(form),
      });
      setNotice(`Your request was received. Reference: ${response.ticketNumber}`);
      setForm({ subject: '', category: 'OTHER', message: '' }); await load();
    } catch (cause) { setError((cause as Error).message); }
    finally { setBusy(false); }
  }
  if (signedOut) return <section className="empty-state"><h2>Sign in to contact support</h2><Link className="primary-link" href="/api/customer/auth/login?returnTo=%2Fsupport">CUSTOMER SIGN IN ↗</Link></section>;
  return <section className="customer-address-layout">
    <form className="customer-address-form" onSubmit={submit}><h2>Send us a message</h2>
      {error && <p className="checkout-error" role="alert">{error}</p>}{notice && <p className="checkout-notice" role="status">{notice}</p>}
      <label>Subject<input required minLength={5} maxLength={160} value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} /></label>
      <label>Category<select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>{['ORDER','PAYMENT','DELIVERY','RETURN','PRODUCT','PRIVACY','ACCOUNT','OTHER'].map((value) => <option key={value}>{value}</option>)}</select></label>
      <label>Message<textarea required minLength={10} maxLength={4000} rows={6} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} /></label>
      <button className="primary-link" type="submit" disabled={busy}>{busy ? 'SENDING…' : 'SUBMIT REQUEST'}</button>
      <small>Please do not include passwords, full card details or unnecessary identity documents.</small>
    </form>
    <div className="customer-address-list"><h2>Your requests</h2>{items.length === 0 ? <p>No support requests yet.</p> : items.map((item) => <article className="customer-address-card" key={item.id}><div><strong>{item.ticketNumber}</strong><p>{item.subject}</p><small>{item.category} · {item.status}</small></div><span>{new Date(item.receivedAt).toLocaleDateString('en-IN')}</span></article>)}</div>
  </section>;
}
