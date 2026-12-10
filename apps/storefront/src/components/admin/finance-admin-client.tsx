'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

type Overview = {
  issuedInvoiceCount: number; issuedInvoiceTotalMinor: string;
  creditNoteCount: number; creditNoteTotalMinor: string;
  draftJournalCount: number; postedJournalCount: number; unbalancedPostedJournalCount: number;
  reconciliationAttentionCount: number; unresolvedReconciliationItemCount: number;
};
type Journal = {
  id: string; journalNumber: string; journalDate: string; sourceType: string; sourceId: string;
  description: string; status: string; createdAt: string; postedAt: string | null;
  debitMinor: string; creditMinor: string; lineCount: number;
};
type ReconciliationRun = {
  id: string; reconciliationType: string; source: string; status: string;
  recordsChecked: number; matchedCount: number; varianceCount: number;
  startedAt: string; completedAt: string | null; summary: Record<string, unknown>;
};
type Envelope<T> = { data?: T; error?: { message?: string } };

function money(minor: string | number) {
  const value = Number(minor);
  if (!Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(value / 100);
}
function date(value: string | null) {
  if (!value) return '—';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? '—' : parsed.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

export function FinanceAdminClient() {
  const router = useRouter();
  const [overview, setOverview] = useState<Overview | null>(null);
  const [journals, setJournals] = useState<Journal[]>([]);
  const [runs, setRuns] = useState<ReconciliationRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const session = await fetch('/api/auth/session', { cache: 'no-store' });
      const auth = await session.json() as { authenticated?: boolean };
      if (!auth.authenticated) { router.replace('/admin/login'); return; }
      const [overviewResponse, journalResponse, runResponse] = await Promise.all([
        fetch('/api/admin/finance/overview', { cache: 'no-store' }),
        fetch('/api/admin/finance/journals?limit=50', { cache: 'no-store' }),
        fetch('/api/admin/finance/reconciliation-runs?limit=50', { cache: 'no-store' }),
      ]);
      const [o, j, r] = await Promise.all([
        overviewResponse.json() as Promise<Envelope<Overview>>,
        journalResponse.json() as Promise<Envelope<Journal[]>>,
        runResponse.json() as Promise<Envelope<ReconciliationRun[]>>,
      ]);
      if ([overviewResponse, journalResponse, runResponse].some(response => response.status === 401)) {
        router.replace('/admin/login'); return;
      }
      if (!overviewResponse.ok) throw new Error(o.error?.message ?? 'Finance overview is unavailable to this account.');
      setOverview(o.data ?? null);
      setJournals(journalResponse.ok ? j.data ?? [] : []);
      setRuns(runResponse.ok ? r.data ?? [] : []);
      if (!journalResponse.ok || !runResponse.ok) setError('Some finance registers are hidden because this account lacks the corresponding read permission.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Finance workspace could not be loaded.');
    } finally { setLoading(false); }
  }, [router]);

  useEffect(() => { void load(); }, [load]);

  return <div className="admin-content">
    <div className="admin-title-row">
      <div><p className="eyebrow">FINANCE & RECONCILIATION</p><h1>Finance workspace</h1><p>Read-only finance registers and reconciliation status. Posting, tax treatment and settlement actions remain gated by approved accounting rules and provider setup.</p></div>
      <button className="admin-secondary-button" type="button" onClick={() => void load()} disabled={loading}>Refresh</button>
    </div>
    {error && <p className="admin-hint" role="status">{error}</p>}
    {loading ? <p>Loading finance registers…</p> : overview && <section className="admin-grid admin-finance-metrics" aria-label="Finance summary">
      <article className="admin-panel"><p className="eyebrow">ISSUED INVOICES</p><h2>{overview.issuedInvoiceCount}</h2><p>{money(overview.issuedInvoiceTotalMinor)}</p></article>
      <article className="admin-panel"><p className="eyebrow">CREDIT NOTES</p><h2>{overview.creditNoteCount}</h2><p>{money(overview.creditNoteTotalMinor)}</p></article>
      <article className="admin-panel"><p className="eyebrow">JOURNALS</p><h2>{overview.postedJournalCount} posted</h2><p>{overview.draftJournalCount} drafts awaiting review</p></article>
      <article className="admin-panel"><p className="eyebrow">POSTED JOURNAL BALANCE EXCEPTIONS</p><h2>{overview.unbalancedPostedJournalCount}</h2><p>Posted journals with unequal debit and credit totals</p></article>
      <article className="admin-panel"><p className="eyebrow">RECONCILIATION ATTENTION</p><h2>{overview.reconciliationAttentionCount}</h2><p>{overview.unresolvedReconciliationItemCount} unresolved items</p></article>
    </section>}
    <section className="admin-panel admin-product-list">
      <div className="admin-list-heading"><div><p className="eyebrow">DOUBLE-ENTRY REGISTER</p><h2>Recent journals</h2></div><span>{journals.length} shown</span></div>
      {loading ? <p>Loading journals…</p> : journals.length === 0 ? <p>No journals are available, or this account does not have journal read access.</p> : <div className="admin-table-wrap"><table><thead><tr><th>Journal</th><th>Date / source</th><th>Description</th><th>Debits</th><th>Credits</th><th>Status</th></tr></thead><tbody>
        {journals.map(item => <tr key={item.id}><td><strong>{item.journalNumber}</strong><small>{item.lineCount} lines</small></td><td>{date(item.journalDate)}<small>{item.sourceType} · {item.sourceId}</small></td><td>{item.description}</td><td>{money(item.debitMinor)}</td><td>{money(item.creditMinor)}</td><td><span className="admin-status">{item.status}</span></td></tr>)}
      </tbody></table></div>}
    </section>
    <section className="admin-panel admin-product-list">
      <div className="admin-list-heading"><div><p className="eyebrow">CONTROL TOTALS</p><h2>Reconciliation runs</h2></div><span>{runs.length} shown</span></div>
      {loading ? <p>Loading reconciliation history…</p> : runs.length === 0 ? <p>No reconciliation runs are available, or this account does not have reconciliation read access.</p> : <div className="admin-table-wrap"><table><thead><tr><th>Type / source</th><th>Started</th><th>Records</th><th>Matched</th><th>Variances</th><th>Status</th></tr></thead><tbody>
        {runs.map(item => <tr key={item.id}><td><strong>{item.reconciliationType}</strong><small>{item.source}</small></td><td>{date(item.startedAt)}<small>Completed {date(item.completedAt)}</small></td><td>{item.recordsChecked}</td><td>{item.matchedCount}</td><td>{item.varianceCount}</td><td><span className="admin-status">{item.status}</span></td></tr>)}
      </tbody></table></div>}
    </section>
    <p className="admin-hint">This workspace is intentionally read-only. It does not create tax invoices or credit notes, post journals, reconcile settlement files, or make accounting classifications. Those require approved GST/accounting rules and controlled source data.</p>
  </div>;
}
