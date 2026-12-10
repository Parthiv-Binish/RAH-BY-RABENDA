'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import './customer.css';

type Address = { id: string; recipientName: string; phone: string; phoneVerifiedAt?: string | null; line1: string; line2?: string | null; landmark?: string | null; postalCode: string; postOffice: string; city: string | null; district: string; state: string; isDefaultShipping: boolean; isDefaultBilling: boolean };
type Pin = { id: string; code: string; state: string; district: string };
type Office = { id: string; name: string; city: string; district: string; state: string };
type Envelope<T> = { data?: T; error?: { message?: string } };

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body) headers.set('Content-Type', 'application/json');
  const response = await fetch('/api/customer/' + path, { ...init, headers, cache: 'no-store' });
  const payload = await response.json().catch(() => ({})) as Envelope<T>;
  if (!response.ok) {
    const error = new Error(payload.error?.message ?? 'Request failed');
    (error as Error & { status?: number }).status = response.status;
    throw error;
  }
  return payload.data as T;
}

export function CustomerAddressesClient() {
  const [items, setItems] = useState<Address[]>([]);
  const [pins, setPins] = useState<Pin[]>([]);
  const [offices, setOffices] = useState<Office[]>([]);
  const [pinQuery, setPinQuery] = useState('');
  const [pinId, setPinId] = useState('');
  const [officeId, setOfficeId] = useState('');
  const [form, setForm] = useState({ recipientName: '', phone: '', line1: '', line2: '', landmark: '', addressType: 'HOME', isDefaultShipping: true, isDefaultBilling: false });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [signedOut, setSignedOut] = useState(false);
  const [otpAddressId, setOtpAddressId] = useState('');
  const [otpCode, setOtpCode] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setItems(await api<Address[]>('addresses')); }
    catch (cause) {
      if ((cause as Error & { status?: number }).status === 401) setSignedOut(true);
      else setError((cause as Error).message);
    } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function searchPins(value: string) {
    setPinQuery(value); setPinId(''); setOfficeId(''); setOffices([]);
    if (!/^[0-9]{3,6}$/.test(value)) { setPins([]); return; }
    try { setPins(await api<Pin[]>(`locations?q=${encodeURIComponent(value)}`)); }
    catch (cause) { setError((cause as Error).message); }
  }
  async function choosePin(id: string) {
    setPinId(id); setOfficeId('');
    try { setOffices(await api<Office[]>(`locations/${id}/post-offices`)); }
    catch (cause) { setError((cause as Error).message); }
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      await api('addresses', { method: 'POST', body: JSON.stringify({ ...form, line2: form.line2 || undefined, landmark: form.landmark || undefined, postalCodeId: pinId, postOfficeId: officeId }) });
      setNotice('Address saved securely.'); setForm({ recipientName: '', phone: '', line1: '', line2: '', landmark: '', addressType: 'HOME', isDefaultShipping: false, isDefaultBilling: false }); setPinQuery(''); setPinId(''); setOfficeId(''); setPins([]); setOffices([]); await load();
    } catch (cause) { setError((cause as Error).message); }
    finally { setBusy(false); }
  }
  async function requestPhoneOtp(addressId: string) {
    setBusy(true); setError(''); setNotice('');
    try { await api('verification/phone/request', { method: 'POST', body: JSON.stringify({ addressId }) }); setOtpAddressId(addressId); setOtpCode(''); setNotice('A WhatsApp verification code was requested. It expires in 5 minutes.'); }
    catch (cause) { setError((cause as Error).message); }
    finally { setBusy(false); }
  }
  async function verifyPhoneOtp() {
    if (!otpAddressId) return;
    setBusy(true); setError(''); setNotice('');
    try { await api('verification/phone/verify', { method: 'POST', body: JSON.stringify({ addressId: otpAddressId, code: otpCode }) }); setOtpAddressId(''); setOtpCode(''); setNotice('Phone number verified successfully.'); await load(); }
    catch (cause) { setError((cause as Error).message); }
    finally { setBusy(false); }
  }

  async function remove(id: string) {
    setBusy(true); setError(''); setNotice('');
    try { await api(`addresses/${id}`, { method: 'DELETE' }); setNotice('Address removed from your active address book.'); await load(); }
    catch (cause) { setError((cause as Error).message); }
    finally { setBusy(false); }
  }

  if (signedOut) return <section className="empty-state"><h2>Sign in to manage addresses</h2><Link className="primary-link" href="/api/customer/auth/login?returnTo=%2Faccount%2Faddresses">CUSTOMER SIGN IN ↗</Link></section>;
  return <section className="customer-address-layout">
    <div className="customer-address-list"><h2>Saved addresses</h2>{loading ? <p>Loading addresses…</p> : items.length === 0 ? <p>No saved addresses yet.</p> : items.map((item) => <article className="customer-address-card" key={item.id}>
      <div><strong>{item.recipientName}</strong><span>{item.isDefaultShipping ? ' · Default delivery' : ''}</span><p>{item.line1}{item.line2 ? `, ${item.line2}` : ''}{item.landmark ? `, ${item.landmark}` : ''}<br />{item.postOffice}, {item.city}, {item.district}, {item.state} — {item.postalCode}<br />{item.phone}</p>{item.phoneVerifiedAt ? <span className="phone-verified">WhatsApp number verified</span> : <button type="button" className="text-button" onClick={() => void requestPhoneOtp(item.id)} disabled={busy}>Verify on WhatsApp</button>}{otpAddressId === item.id && <div className="phone-otp-entry"><label>6-digit WhatsApp code<input inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" value={otpCode} onChange={(event) => setOtpCode(event.target.value.replace(/[^0-9]/g, '').slice(0, 6))} /></label><button type="button" className="text-button" onClick={() => void verifyPhoneOtp()} disabled={busy || otpCode.length !== 6}>Verify code</button></div>}</div>
      <button type="button" className="text-button" onClick={() => void remove(item.id)} disabled={busy}>Remove</button>
    </article>)}</div>
    <form className="customer-address-form" onSubmit={save}>
      <h2>Add a delivery address</h2>
      {error && <p className="checkout-error" role="alert">{error}</p>}{notice && <p className="checkout-notice" role="status">{notice}</p>}
      <label>Recipient name<input required minLength={2} maxLength={120} value={form.recipientName} onChange={(e) => setForm({ ...form, recipientName: e.target.value })} /></label>
      <label>Mobile number<input required inputMode="tel" pattern="\\+?[1-9][0-9]{9,14}" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="10-digit mobile number" /></label>
      <label>Address line 1<input required minLength={4} maxLength={240} value={form.line1} onChange={(e) => setForm({ ...form, line1: e.target.value })} /></label>
      <label>Address line 2<input maxLength={240} value={form.line2} onChange={(e) => setForm({ ...form, line2: e.target.value })} /></label>
      <label>Landmark<input maxLength={160} value={form.landmark} onChange={(e) => setForm({ ...form, landmark: e.target.value })} /></label>
      <label>PIN code<input required inputMode="numeric" minLength={3} maxLength={6} value={pinQuery} onChange={(e) => void searchPins(e.target.value.replace(/[^0-9]/g, ''))} placeholder="Start with 3 digits" /></label>
      {pins.length > 0 && <label>Matching PIN code<select value={pinId} onChange={(e) => void choosePin(e.target.value)} required><option value="">Choose PIN code</option>{pins.map((pin) => <option key={pin.id} value={pin.id}>{pin.code} · {pin.district}, {pin.state}</option>)}</select></label>}
      {pinId && <label>Post office / locality<select value={officeId} onChange={(e) => setOfficeId(e.target.value)} required><option value="">Choose post office</option>{offices.map((office) => <option key={office.id} value={office.id}>{office.name} · {office.city}</option>)}</select></label>}
      <label>Address type<select value={form.addressType} onChange={(e) => setForm({ ...form, addressType: e.target.value })}><option value="HOME">Home</option><option value="WORK">Work</option><option value="OTHER">Other</option></select></label>
      <label className="customer-address-check"><input type="checkbox" checked={form.isDefaultShipping} onChange={(e) => setForm({ ...form, isDefaultShipping: e.target.checked })} /> Set as default delivery address</label>
      <label className="customer-address-check"><input type="checkbox" checked={form.isDefaultBilling} onChange={(e) => setForm({ ...form, isDefaultBilling: e.target.checked })} /> Set as default billing address</label>
      <button className="primary-link" type="submit" disabled={busy || !pinId || !officeId}>{busy ? 'SAVING…' : 'SAVE ADDRESS'}</button>
    </form>
  </section>;
}
