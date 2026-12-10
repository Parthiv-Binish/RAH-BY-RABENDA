'use client';

import { useCallback, useEffect, useState } from 'react';

type Refund = { refundRequestId: string; orderNumber: string; amountMinor: string; reason: string; status: string; createdAt: string; provider: string; providerPaymentId: string | null };
type Envelope<T> = { data?: T; error?: { message?: string } };
function money(minor: string) { return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(Number(minor) / 100); }
function date(value: string) { const parsed = new Date(value); return Number.isNaN(parsed.getTime()) ? '—' : parsed.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }); }

export function OperationsRefundClient() {
  const [refunds, setRefunds] = useState<Refund[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const response = await fetch('/api/admin/operations/refunds', { cache: 'no-store' });
      const payload = await response.json() as Envelope<Refund[]>;
      if (!response.ok) throw new Error(payload.error?.message ?? 'Refund queue is unavailable.');
      setRefunds(payload.data ?? []);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load refund queue.'); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function act(refund: Refund, action: 'approve' | 'process') {
    setBusy(true); setError(''); setNotice('');
    try {
      const response = await fetch('/api/admin/operations/refunds/' + encodeURIComponent(refund.refundRequestId) + '/' + action, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(action === 'approve' ? { note: notes[refund.refundRequestId] ?? '' } : {}),
        cache: 'no-store',
      });
      const payload = await response.json() as Envelope<{ status?: string; reconciliationRequired?: boolean }>;
      if (!response.ok) throw new Error(payload.error?.message ?? 'Refund action failed.');
      setNotice(action === 'approve' ? 'Refund approved. Provider processing remains a separate controlled step.' : payload.data?.reconciliationRequired ? 'Provider result is ambiguous. Reconciliation is required; do not retry automatically.' : 'Refund processing status: ' + (payload.data?.status ?? 'accepted'));
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Refund action failed.'); }
    finally { setBusy(false); }
  }

  return <section className="admin-content">
    <div className="admin-title-row"><div><p className="eyebrow">PAYMENTS & FINANCE</p><h2>Refund approvals</h2><p>Approve refund requests separately from provider processing. Ambiguous provider outcomes require reconciliation.</p></div><button className="admin-secondary-button" type="button" onClick={() => void load()} disabled={busy}>Refresh</button></div>
    {error && <p className="admin-error" role="alert">{error}</p>}{notice && <p className="admin-hint" role="status">{notice}</p>}
    {refunds.length === 0 ? <p>No pending refund requests.</p> : <div className="admin-table-wrap"><table><thead><tr><th>Order</th><th>Reason</th><th>Amount</th><th>Provider</th><th>Status</th><th>Actions</th></tr></thead><tbody>
      {refunds.map((refund) => <tr key={refund.refundRequestId}>
        <td>{refund.orderNumber}<small>{date(refund.createdAt)}</small></td><td>{refund.reason}</td><td>{money(refund.amountMinor)}</td><td>{refund.provider}{refund.providerPaymentId ? <small>Payment reference recorded</small> : <small>No provider payment reference</small>}</td><td>{refund.status}</td>
        <td>{refund.status === 'REQUESTED' && <div><label>Approval note<input minLength={3} maxLength={500} value={notes[refund.refundRequestId] ?? ''} onChange={(event) => setNotes({ ...notes, [refund.refundRequestId]: event.target.value })} /></label><button className="admin-primary-button" type="button" disabled={busy || (notes[refund.refundRequestId] ?? '').trim().length < 3} onClick={() => void act(refund, 'approve')}>Approve</button></div>}
          {refund.status === 'APPROVED' && <button className="admin-secondary-button" type="button" disabled={busy} onClick={() => void act(refund, 'process')}>Submit to provider</button>}
          {['PROCESSING','FAILED'].includes(refund.status) && <small>Reconcile provider state before any further action. Automatic retries are disabled.</small>}
        </td>
      </tr>)}
    </tbody></table></div>}
    <p className="admin-hint">Provider processing is unavailable until credentials are configured and payments are deliberately enabled. Never retry a refund with an ambiguous provider response; reconcile first.</p>
  </section>;
}
