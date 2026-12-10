'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';

type AuditItem = {
  id: string; action: string; entityType: string; entityId: string | null;
  reason: string | null; correlationId: string | null; createdAt: string; actorEmployeeCode: string;
};
type Envelope<T> = { data?: T; error?: { code?: string; message?: string } };

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

export function AuditAdminClient() {
  const router = useRouter();
  const [items, setItems] = useState<AuditItem[]>([]);
  const [action, setAction] = useState('');
  const [entityType, setEntityType] = useState('');
  const [entityId, setEntityId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searched, setSearched] = useState(false);

  const load = useCallback(async (filters?: { action: string; entityType: string; entityId: string }) => {
    setLoading(true); setError('');
    try {
      const session = await fetch('/api/auth/session', { cache: 'no-store' });
      const auth = await session.json() as { authenticated?: boolean };
      if (!auth.authenticated) { router.replace('/admin/login'); return; }
      const query = new URLSearchParams({ limit: '100' });
      if (filters?.action.trim()) query.set('action', filters.action.trim());
      if (filters?.entityType.trim()) query.set('entityType', filters.entityType.trim().toUpperCase());
      if (filters?.entityId.trim()) query.set('entityId', filters.entityId.trim());
      const response = await fetch('/api/admin/audit?' + query.toString(), { cache: 'no-store' });
      const payload = await response.json() as Envelope<AuditItem[]>;
      if (response.status === 401) { router.replace('/admin/login'); return; }
      if (!response.ok) throw new Error(payload.error?.message ?? 'Audit history is not available to this account.');
      setItems(payload.data ?? []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load audit history.');
      setItems([]);
    } finally { setLoading(false); }
  }, [router]);

  useEffect(() => { void load({ action: '', entityType: '', entityId: '' }); }, [load]);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSearched(true);
    void load({ action, entityType, entityId });
  }

  return <div className="admin-content">
    <div className="admin-title-row">
      <div><p className="eyebrow">SECURITY & GOVERNANCE</p><h1>Audit history</h1><p>Restricted, read-only event history. Sensitive before/after snapshots are intentionally not exposed here.</p></div>
      <button className="admin-secondary-button" type="button" onClick={() => void load({ action, entityType, entityId })} disabled={loading}>Refresh</button>
    </div>
    <form className="admin-panel admin-product-form" onSubmit={search}>
      <label>Action contains<input maxLength={100} value={action} onChange={(event) => setAction(event.target.value)} placeholder="e.g. PRODUCT_MEDIA" /></label>
      <label>Entity type<input maxLength={80} value={entityType} onChange={(event) => setEntityType(event.target.value)} placeholder="e.g. PRODUCT" /></label>
      <label>Entity ID<input maxLength={120} value={entityId} onChange={(event) => setEntityId(event.target.value)} /></label>
      <button className="admin-primary-button" type="submit" disabled={loading}>Apply filters</button>
    </form>
    {error && <p className="admin-error" role="alert">{error}</p>}
    {loading ? <p>Loading audit history…</p> : items.length === 0 ? <p>{searched ? 'No audit events match these filters.' : 'No audit events are available to this account.'}</p> : (
      <section className="admin-panel admin-product-list">
        <div className="admin-list-heading"><div><p className="eyebrow">APPEND-ONLY EVENT REGISTER</p><h2>Recent events</h2></div><span>{items.length} shown · max 100</span></div>
        <div className="admin-table-wrap"><table><thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Entity</th><th>Reason / correlation</th></tr></thead><tbody>
          {items.map((item) => <tr key={item.id}>
            <td>{formatDate(item.createdAt)}</td>
            <td>{item.actorEmployeeCode}</td>
            <td><strong>{item.action}</strong></td>
            <td>{item.entityType}<small>{item.entityId ?? '—'}</small></td>
            <td>{item.reason ?? '—'}<small>{item.correlationId ? 'Request ' + item.correlationId : ''}</small></td>
          </tr>)}
        </tbody></table></div>
      </section>
    )}
    <p className="admin-hint">Access is restricted by the server-side audit.read permission. This screen does not provide event mutation or raw JSON snapshot access.</p>
  </div>;
}
