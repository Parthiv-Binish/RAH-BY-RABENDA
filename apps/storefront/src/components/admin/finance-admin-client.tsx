'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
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
type EligibleRefund = { refundRequestId: string; returnRequestId: string | null; amountMinor: string; orderNumber: string; invoiceId: string; invoiceNumber: string; invoiceDate: string };
type CreditNoteDraft = { id: string; creditNoteNumber: string; invoiceId: string; invoiceNumber: string; refundRequestId: string; issueDate: string; reason: string; taxableValueMinor: string; taxMinor: string; totalMinor: string; status: string; createdBy: string; approvedBy: string | null; createdAt: string };
type CreditNote = { id: string; creditNoteNumber: string; invoiceNumber: string; issueDate: string; reason: string; taxableValueMinor: string; taxMinor: string; totalMinor: string; cgstMinor: string | null; sgstMinor: string | null; igstMinor: string | null; cessMinor: string | null; createdAt: string };
type Envelope<T> = { data?: T; error?: { message?: string } };

function money(minor: string | number) {
  const value = Number(minor);
  if (!Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(value / 100);
}
function minorFromRupees(value: string): number | null {
  const normalized = value.trim();
  if (!/^[0-9]{1,10}(?:\\.[0-9]{1,2})?$/.test(normalized)) return null;
  const [whole, fraction = ''] = normalized.split('.');
  const minor = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
  return minor <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(minor) : null;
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
  const [eligibleRefunds, setEligibleRefunds] = useState<EligibleRefund[]>([]);
  const [creditNoteDrafts, setCreditNoteDrafts] = useState<CreditNoteDraft[]>([]);
  const [creditNotes, setCreditNotes] = useState<CreditNote[]>([]);
  const [selectedRefundId, setSelectedRefundId] = useState('');
  const [creditNoteNumber, setCreditNoteNumber] = useState('');
  const [creditNoteDate, setCreditNoteDate] = useState(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()));
  const [creditNoteReason, setCreditNoteReason] = useState('');
  const [taxableRupees, setTaxableRupees] = useState('');
  const [cgstRupees, setCgstRupees] = useState('0');
  const [sgstRupees, setSgstRupees] = useState('0');
  const [igstRupees, setIgstRupees] = useState('0');
  const [cessRupees, setCessRupees] = useState('0');
  const [actionBusy, setActionBusy] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const session = await fetch('/api/auth/session', { cache: 'no-store' });
      const auth = await session.json() as { authenticated?: boolean };
      if (!auth.authenticated) { router.replace('/admin/login'); return; }
      const [overviewResponse, journalResponse, runResponse, eligibleResponse, draftResponse, creditNoteResponse] = await Promise.all([
        fetch('/api/admin/finance/overview', { cache: 'no-store' }),
        fetch('/api/admin/finance/journals?limit=50', { cache: 'no-store' }),
        fetch('/api/admin/finance/reconciliation-runs?limit=50', { cache: 'no-store' }),
        fetch('/api/admin/finance/credit-note-eligible-refunds', { cache: 'no-store' }),
        fetch('/api/admin/finance/credit-note-drafts?limit=50', { cache: 'no-store' }),
        fetch('/api/admin/finance/credit-notes', { cache: 'no-store' }),
      ]);
      const [o, j, r, eligible, drafts, issued] = await Promise.all([
        overviewResponse.json() as Promise<Envelope<Overview>>,
        journalResponse.json() as Promise<Envelope<Journal[]>>,
        runResponse.json() as Promise<Envelope<ReconciliationRun[]>>,
        eligibleResponse.json() as Promise<Envelope<EligibleRefund[]>>,
        draftResponse.json() as Promise<Envelope<CreditNoteDraft[]>>,
        creditNoteResponse.json() as Promise<Envelope<CreditNote[]>>,
      ]);
      if ([overviewResponse, journalResponse, runResponse].some(response => response.status === 401)) {
        router.replace('/admin/login'); return;
      }
      if (!overviewResponse.ok) throw new Error(o.error?.message ?? 'Finance overview is unavailable to this account.');
      setOverview(o.data ?? null);
      setJournals(journalResponse.ok ? j.data ?? [] : []);
      setRuns(runResponse.ok ? r.data ?? [] : []);
      setEligibleRefunds(eligibleResponse.ok ? eligible.data ?? [] : []);
      setCreditNoteDrafts(draftResponse.ok ? drafts.data ?? [] : []);
      setCreditNotes(creditNoteResponse.ok ? issued.data ?? [] : []);
      if (!journalResponse.ok || !runResponse.ok) setError('Some finance registers are hidden because this account lacks the corresponding read permission.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Finance workspace could not be loaded.');
    } finally { setLoading(false); }
  }, [router]);


  const selectedRefund = eligibleRefunds.find((item) => item.refundRequestId === selectedRefundId);
  const taxableMinor = minorFromRupees(taxableRupees);
  const cgstMinor = minorFromRupees(cgstRupees);
  const sgstMinor = minorFromRupees(sgstRupees);
  const igstMinor = minorFromRupees(igstRupees);
  const cessMinor = minorFromRupees(cessRupees);
  const proposedCreditTotal = [taxableMinor,cgstMinor,sgstMinor,igstMinor,cessMinor].every((value) => value !== null)
    ? (taxableMinor ?? 0) + (cgstMinor ?? 0) + (sgstMinor ?? 0) + (igstMinor ?? 0) + (cessMinor ?? 0) : null;

  async function createCreditNoteDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setActionBusy('create-credit-note'); setError(''); setMessage('');
    if (!selectedRefund || proposedCreditTotal === null || proposedCreditTotal.toString() !== selectedRefund.amountMinor) {
      setError('Enter non-negative rupee amounts with at most two decimal places, and ensure taxable value plus GST/cess components exactly equals the succeeded refund amount.');
      setActionBusy(''); return;
    }
    try {
      const response = await fetch('/api/admin/finance/credit-note-drafts', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          creditNoteNumber, invoiceId: selectedRefund.invoiceId, refundRequestId: selectedRefund.refundRequestId,
          returnRequestId: selectedRefund.returnRequestId, issueDate: creditNoteDate, reason: creditNoteReason,
          taxableValueMinor: taxableMinor, cgstMinor, sgstMinor, igstMinor, cessMinor,
        }),
      });
      const payload = await response.json() as Envelope<{ id: string }>;
      if (!response.ok) throw new Error(payload.error?.message ?? 'Credit note draft could not be created.');
      setMessage('Credit note draft created. Submit it for independent finance approval.');
      setCreditNoteNumber(''); setCreditNoteReason(''); setTaxableRupees('');
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Credit note draft failed.'); }
    finally { setActionBusy(''); }
  }

  async function creditNoteTransition(item: CreditNoteDraft, action: 'submit' | 'approve' | 'reject') {
    const note = window.prompt(action === 'approve' ? 'Tax/accounting approval note (min 10 characters):' : action === 'reject' ? 'Rejection reason (min 10 characters):' : 'Submission note (min 10 characters):');
    if (!note || note.trim().length < 10) return;
    setActionBusy(item.id); setError(''); setMessage('');
    try {
      const response = await fetch('/api/admin/finance/credit-note-drafts/' + item.id + '/' + action, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ note: note.trim() }),
      });
      const payload = await response.json() as Envelope<unknown>;
      if (!response.ok) throw new Error(payload.error?.message ?? 'Credit note workflow transition failed.');
      setMessage(action === 'approve' ? 'Credit note issued and permanently recorded.' : action === 'reject' ? 'Credit note draft rejected. A new draft may be prepared after review.' : 'Credit note submitted for independent approval.');
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Credit note workflow failed.'); }
    finally { setActionBusy(''); }
  }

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
    <section className="admin-panel">
      <p className="eyebrow">TAX DOCUMENT CONTROL</p><h2>Create credit note draft</h2>
      <p className="admin-hint">Only succeeded, approved refunds linked to issued invoices are eligible. Enter the tax split confirmed by the finance/tax reviewer; the application does not calculate GST rates or decide place of supply.</p>
      <form className="admin-product-form" onSubmit={createCreditNoteDraft}>
        <label>Settled refund / invoice<select required value={selectedRefundId} onChange={(event) => setSelectedRefundId(event.target.value)}><option value="">Choose an eligible refund</option>{eligibleRefunds.map((item) => <option key={item.refundRequestId} value={item.refundRequestId}>{item.orderNumber} · {item.invoiceNumber} · {money(item.amountMinor)}</option>)}</select></label>
        {selectedRefund && <p>Invoice date: {selectedRefund.invoiceDate} · Refund total: {money(selectedRefund.amountMinor)}</p>}
        <label>Credit note number<input required minLength={4} maxLength={40} value={creditNoteNumber} onChange={(event) => setCreditNoteNumber(event.target.value)} placeholder="CN/2026/0001" /></label>
        <label>Issue date<input required type="date" value={creditNoteDate} onChange={(event) => setCreditNoteDate(event.target.value)} /></label>
        <label>Taxable value (₹)<input required type="number" min="0" step="0.01" value={taxableRupees} onChange={(event) => setTaxableRupees(event.target.value)} /></label>
        <label>CGST (₹)<input required type="number" min="0" step="0.01" value={cgstRupees} onChange={(event) => setCgstRupees(event.target.value)} /></label>
        <label>SGST (₹)<input required type="number" min="0" step="0.01" value={sgstRupees} onChange={(event) => setSgstRupees(event.target.value)} /></label>
        <label>IGST (₹)<input required type="number" min="0" step="0.01" value={igstRupees} onChange={(event) => setIgstRupees(event.target.value)} /></label>
        <label>Cess (₹)<input required type="number" min="0" step="0.01" value={cessRupees} onChange={(event) => setCessRupees(event.target.value)} /></label>
        <label>Reason<textarea required minLength={10} maxLength={500} rows={3} value={creditNoteReason} onChange={(event) => setCreditNoteReason(event.target.value)} /></label>
        <p>Proposed credit note total: {proposedCreditTotal === null ? 'Enter valid amounts' : money(proposedCreditTotal)} {selectedRefund ? '· must equal ' + money(selectedRefund.amountMinor) : ''}</p>
        <button className="admin-primary-button" type="submit" disabled={actionBusy !== '' || !selectedRefund || proposedCreditTotal === null || proposedCreditTotal.toString() !== selectedRefund.amountMinor}>{actionBusy === 'create-credit-note' ? 'Creating…' : 'Create draft'}</button>
      </form>
    </section>
    <section className="admin-panel admin-product-list">
      <div className="admin-list-heading"><div><p className="eyebrow">MAKER-CHECKER QUEUE</p><h2>Credit note drafts</h2></div><span>{creditNoteDrafts.length}</span></div>
      {creditNoteDrafts.length === 0 ? <p>No credit note drafts are awaiting action.</p> : <div className="admin-table-wrap"><table><thead><tr><th>Number / invoice</th><th>Refund</th><th>Issue date</th><th>Total</th><th>Status</th><th>Action</th></tr></thead><tbody>
        {creditNoteDrafts.map((item) => <tr key={item.id}><td><strong>{item.creditNoteNumber}</strong><small>{item.invoiceNumber}</small></td><td>{item.refundRequestId}</td><td>{item.issueDate}</td><td>{money(item.totalMinor)}</td><td><span className="admin-status">{item.status}</span></td><td>{item.status === 'DRAFT' ? <button className="admin-secondary-button" type="button" disabled={actionBusy !== ''} onClick={() => void creditNoteTransition(item, 'submit')}>Submit</button> : item.status === 'PENDING_APPROVAL' ? <div className="admin-actions"><button className="admin-secondary-button" type="button" disabled={actionBusy !== ''} onClick={() => void creditNoteTransition(item, 'approve')}>Approve & issue</button><button className="admin-secondary-button" type="button" disabled={actionBusy !== ''} onClick={() => void creditNoteTransition(item, 'reject')}>Reject</button></div> : '—'}</td></tr>)}
      </tbody></table></div>}
    </section>
    <section className="admin-panel admin-product-list">
      <div className="admin-list-heading"><div><p className="eyebrow">ISSUED TAX DOCUMENTS</p><h2>Credit notes</h2></div><span>{creditNotes.length}</span></div>
      {creditNotes.length === 0 ? <p>No credit notes have been issued through this workflow.</p> : <div className="admin-table-wrap"><table><thead><tr><th>Credit note</th><th>Invoice</th><th>Date</th><th>Taxable</th><th>Tax</th><th>Total</th></tr></thead><tbody>
        {creditNotes.map((item) => <tr key={item.id}><td><strong>{item.creditNoteNumber}</strong></td><td>{item.invoiceNumber}</td><td>{item.issueDate}</td><td>{money(item.taxableValueMinor)}</td><td>{money(item.taxMinor)}</td><td>{money(item.totalMinor)}</td></tr>)}
      </tbody></table></div>}
    </section>
    {message && <p className="admin-hint" role="status">{message}</p>}
    <p className="admin-hint">Credit notes are issued only after refund settlement and independent finance approval. The system records the manually reviewed tax split and invoice snapshots; it does not calculate GST, choose HSN/SAC, determine place of supply or replace accountant/legal approval.</p>
  </div>;
}
