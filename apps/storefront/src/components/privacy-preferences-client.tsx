'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';

type PrivacyRequest = { requestNumber: string; requestType: string; status: string; verificationStatus: string; receivedAt: string; resolvedAt: string | null };
type Envelope<T> = { data?: T; error?: { message?: string } };

export function PrivacyPreferencesClient() {
  const router = useRouter();
  const [items, setItems] = useState<PrivacyRequest[]>([]);
  const [requestType, setRequestType] = useState('ACCESS');
  const [details, setDetails] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const session = await fetch('/api/auth/session', { cache: 'no-store' });
      const auth = await session.json() as { authenticated: boolean };
      if (!auth.authenticated) { router.replace('/account'); return; }
      const response = await fetch('/api/privacy/requests', { cache: 'no-store' });
      const payload = await response.json() as Envelope<PrivacyRequest[]>;
      if (!response.ok) throw new Error(payload.error?.message ?? 'Privacy request history is unavailable.');
      setItems(payload.data ?? []);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not load privacy requests.');
    } finally { setLoading(false); }
  }, [router]);

  useEffect(() => { void load(); }, [load]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setMessage('');
    try {
      const response = await fetch('/api/privacy/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestType, details: details.trim() || undefined }),
      });
      const payload = await response.json() as Envelope<PrivacyRequest>;
      if (!response.ok) throw new Error(payload.error?.message ?? 'Your request could not be submitted.');
      setMessage(`Request ${payload.data?.requestNumber ?? ''} was received. Keep this reference for follow-up.`);
      setDetails('');
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Your request could not be submitted.');
    } finally { setSubmitting(false); }
  }

  return <section className="policy-page">
    <h2>Submit a privacy request</h2>
    <p>Sign in to submit and track a request associated with your account. Do not include passwords, OTPs, payment credentials or unnecessary identity documents.</p>
    <form onSubmit={submit} className="account-form">
      <label htmlFor="privacy-request-type">Request type</label>
      <select id="privacy-request-type" value={requestType} onChange={(event) => setRequestType(event.target.value)}>
        <option value="ACCESS">Access / summary of personal data</option>
        <option value="CORRECTION">Correction or update</option>
        <option value="ERASURE">Erasure where applicable</option>
        <option value="CONSENT_WITHDRAWAL">Consent withdrawal</option>
        <option value="GRIEVANCE">Privacy grievance</option>
        <option value="NOMINATION">Nomination</option>
      </select>
      <label htmlFor="privacy-request-details">Details (optional)</label>
      <textarea id="privacy-request-details" maxLength={2000} rows={4} value={details} onChange={(event) => setDetails(event.target.value)} placeholder="Describe the request without adding sensitive credentials." />
      <button type="submit" disabled={submitting}>{submitting ? 'Submitting…' : 'Submit request'}</button>
    </form>
    {message && <p role="status">{message}</p>}
    <h2>Your requests</h2>
    {loading ? <p>Loading request history…</p> : items.length === 0 ? <p>No privacy requests have been submitted.</p> : <ul>{items.map((item) => <li key={item.requestNumber}><strong>{item.requestNumber}</strong> · {item.requestType} · {item.status} ({item.verificationStatus})</li>)}</ul>}
  </section>;
}
