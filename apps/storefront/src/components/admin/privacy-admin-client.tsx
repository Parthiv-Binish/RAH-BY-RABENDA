'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

type CaseItem = { id: string; requestNumber: string; requestType: string; status: string; verificationStatus: string; receivedAt: string; resolvedAt: string | null };
type EventItem = { eventType: string; fromStatus: string | null; toStatus: string | null; note: string | null; createdAt: string };
type Detail = CaseItem & { details: string | null; events: EventItem[] };
type Envelope<T> = { data?: T; error?: { code?: string; message?: string } };

function date(value: string) {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? '—' : parsed.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

export function PrivacyAdminClient() {
  const router = useRouter();
  const [items, setItems] = useState<CaseItem[]>([]);
  const [selected, setSelected] = useState<Detail | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const session = await fetch('/api/auth/session', { cache: 'no-store' });
      const auth = await session.json() as { authenticated: boolean };
      if (!auth.authenticated) { router.replace('/admin/login'); return; }
      const response = await fetch('/api/admin/privacy/requests?limit=100', { cache: 'no-store' });
      const payload = await response.json() as Envelope<CaseItem[]>;
      if (!response.ok) throw new Error(payload.error?.message ?? 'Privacy case queue is unavailable.');
      setItems(payload.data ?? []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load privacy cases.');
    } finally { setLoading(false); }
  }, [router]);

  useEffect(() => { void load(); }, [load]);

  async function openCase(requestNumber: string) {
    setError('');
    try {
      const response = await fetch(`/api/admin/privacy/requests/${encodeURIComponent(requestNumber)}`, { cache: 'no-store' });
      const payload = await response.json() as Envelope<Detail>;
      if (!response.ok || !payload.data) throw new Error(payload.error?.message ?? 'Privacy case could not be loaded.');
      setSelected(payload.data);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load privacy case.');
    }
  }

  return <div className="admin-content">
    <div className="admin-title-row">
      <div><p className="eyebrow">DATA RIGHTS & CUSTOMER CARE</p><h1>Privacy request cases</h1><p>Restricted staff view of customer-submitted privacy requests and their recorded history.</p></div>
      <button className="admin-secondary-button" type="button" onClick={() => void load()} disabled={loading}>Refresh</button>
    </div>
    {error && <p className="admin-error" role="alert">{error}</p>}
    {loading ? <p>Loading privacy cases…</p> : items.length === 0 ? <p>No privacy requests are available.</p> : (
      <div className="admin-grid">
        <section className="admin-panel admin-product-list">
          <div className="admin-list-heading"><div><p className="eyebrow">CASE REGISTER</p><h2>Requests</h2></div><span>{items.length}</span></div>
          <div className="admin-table-wrap"><table><thead><tr><th>Reference</th><th>Type</th><th>Status</th><th>Received</th></tr></thead><tbody>
            {items.map((item) => <tr key={item.id}><td><button className="admin-back-link" type="button" onClick={() => void openCase(item.requestNumber)}>{item.requestNumber}</button></td><td>{item.requestType}</td><td>{item.status}<small>{item.verificationStatus}</small></td><td>{date(item.receivedAt)}</td></tr>)}
          </tbody></table></div>
        </section>
        {selected && <section className="admin-panel">
          <p className="eyebrow">CASE DETAIL</p><h2>{selected.requestNumber}</h2>
          <p><strong>{selected.requestType}</strong> · {selected.status} · {selected.verificationStatus}</p>
          <p>Received: {date(selected.receivedAt)}</p>
          {selected.resolvedAt && <p>Resolved: {date(selected.resolvedAt)}</p>}
          <h3>Customer description</h3><p>{selected.details || 'No additional details supplied.'}</p>
          <h3>Recorded history</h3>
          {selected.events.length === 0 ? <p>No case events recorded.</p> : <ol>{selected.events.map((event, index) => <li key={index}><strong>{event.eventType}</strong> · {date(event.createdAt)}<p>{event.fromStatus ?? '—'} → {event.toStatus ?? '—'}</p>{event.note && <p>{event.note}</p>}</li>)}</ol>}
        </section>}
      </div>
    )}
    <p className="admin-hint">This workspace is read-only. Verify requester identity before fulfilling access, correction or erasure requests. Do not place identity documents or unnecessary personal data in case notes. Resolution and deletion actions remain restricted until the applicable retention and verification rules are configured.</p>
  </div>;
}
