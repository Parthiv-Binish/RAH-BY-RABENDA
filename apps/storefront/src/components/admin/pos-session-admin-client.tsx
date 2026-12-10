'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';

type Store = { id: string; code: string; name: string; timezone: string };
type Terminal = { id: string; storeId: string; terminalCode: string; name: string };
type Session = { id: string; terminalId: string; terminalCode: string; status: string; openingCashMinor: string; expectedCashMinor: string | null; varianceMinor: string | null; cashierId: string; closedBy: string | null; openedAt: string };
type Envelope<T> = { data?: T; error?: { code?: string; message?: string } };

function money(minor: string | null) {
  if (minor === null) return '—';
  const value = Number(minor);
  return Number.isFinite(value) ? new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(value / 100) : '—';
}
function minorFromRupees(value: string): number | null {
  if (!value.trim()) return null;
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0 || amount > 10_000_000_000) return null;
  return Math.round(amount * 100);
}

export function PosSessionAdminClient() {
  const router = useRouter();
  const [stores, setStores] = useState<Store[]>([]);
  const [storeId, setStoreId] = useState('');
  const [terminals, setTerminals] = useState<Terminal[]>([]);
  const [terminalId, setTerminalId] = useState('');
  const [sessions, setSessions] = useState<Session[]>([]);
  const [openingCash, setOpeningCash] = useState('0');
  const [terminalCode, setTerminalCode] = useState('');
  const [terminalName, setTerminalName] = useState('');
  const [closingCounts, setClosingCounts] = useState<Record<string, string>>({});
  const [varianceReasons, setVarianceReasons] = useState<Record<string, string>>({});
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const sessionResponse = await fetch('/api/auth/session', { cache: 'no-store' });
      const auth = await sessionResponse.json() as { authenticated?: boolean };
      if (!auth.authenticated) { router.replace('/admin/login'); return; }
      const storeResponse = await fetch('/api/admin/pos/stores', { cache: 'no-store' });
      const storePayload = await storeResponse.json() as Envelope<Store[]>;
      if (storeResponse.status === 401) { router.replace('/admin/login'); return; }
      if (!storeResponse.ok) throw new Error(storePayload.error?.message ?? 'POS store access is unavailable.');
      const availableStores = storePayload.data ?? [];
      setStores(availableStores);
      const chosenStore = availableStores.find((item) => item.id === storeId) ?? availableStores[0];
      if (!chosenStore) { setTerminals([]); setSessions([]); return; }
      if (chosenStore.id !== storeId) setStoreId(chosenStore.id);
      const [terminalResponse, sessionListResponse] = await Promise.all([
        fetch('/api/admin/pos/terminals?storeId=' + encodeURIComponent(chosenStore.id), { cache: 'no-store' }),
        fetch('/api/admin/pos/sessions/current?storeId=' + encodeURIComponent(chosenStore.id), { cache: 'no-store' }),
      ]);
      const terminalPayload = await terminalResponse.json() as Envelope<Terminal[]>;
      const sessionPayload = await sessionListResponse.json() as Envelope<Session[]>;
      if (!terminalResponse.ok) throw new Error(terminalPayload.error?.message ?? 'POS terminals are unavailable.');
      if (!sessionListResponse.ok) throw new Error(sessionPayload.error?.message ?? 'POS sessions are unavailable.');
      setTerminals(terminalPayload.data ?? []);
      setSessions(sessionPayload.data ?? []);
      const selectedTerminal = (terminalPayload.data ?? []).find((item) => item.id === terminalId) ?? terminalPayload.data?.[0];
      if (selectedTerminal && selectedTerminal.id !== terminalId) setTerminalId(selectedTerminal.id);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load POS sessions.'); }
    finally { setLoading(false); }
  }, [router, storeId, terminalId]);

  useEffect(() => { void load(); }, [load]);

  async function openSession(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amount = minorFromRupees(openingCash);
    if (amount === null || !storeId || !terminalId) { setError('Choose a store and terminal and enter a valid opening float.'); return; }
    setBusy('open'); setError(''); setMessage('');
    try {
      const response = await fetch('/api/admin/pos/sessions/open', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ storeId, terminalId, openingCashMinor: amount }) });
      const payload = await response.json() as Envelope<unknown>;
      if (!response.ok) throw new Error(payload.error?.message ?? 'POS session could not be opened.');
      setMessage('Cashier session opened and opening float recorded.'); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'POS session could not be opened.'); }
    finally { setBusy(''); }
  }

  async function createTerminal(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!storeId) return;
    setBusy('terminal'); setError(''); setMessage('');
    try {
      const response = await fetch('/api/admin/pos/terminals', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storeId, terminalCode: terminalCode.trim().toUpperCase(), name: terminalName.trim() }),
      });
      const payload = await response.json() as Envelope<unknown>;
      if (!response.ok) throw new Error(payload.error?.message ?? 'Terminal could not be created. POS manager access may be required.');
      setTerminalCode(''); setTerminalName(''); setMessage('POS terminal created and audited.'); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Terminal creation failed.'); }
    finally { setBusy(''); }
  }

  async function closeSession(item: Session) {
    const amount = minorFromRupees(closingCounts[item.id] ?? '');
    if (amount === null) { setError('Enter a valid counted cash amount.'); return; }
    setBusy(item.id); setError(''); setMessage('');
    const varianceReason = varianceReasons[item.id]?.trim();
    try {
      const response = await fetch('/api/admin/pos/sessions/' + item.id + '/close', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storeId, countedCashMinor: amount, ...(varianceReason ? { varianceReason } : {}) }),
      });
      const payload = await response.json() as Envelope<{ status: string }>;
      if (!response.ok) throw new Error(payload.error?.message ?? 'POS session could not be closed.');
      setMessage(payload.data?.status === 'CLOSED' ? 'Till balanced and session closed.' : 'Cash variance recorded for independent manager review.');
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'POS session close failed.'); }
    finally { setBusy(''); }
  }

  async function reviewVariance(item: Session) {
    const note = reviewNotes[item.id]?.trim();
    if (!note || note.length < 10) { setError('Enter a variance review note of at least 10 characters.'); return; }
    setBusy(item.id); setError(''); setMessage('');
    try {
      const response = await fetch('/api/admin/pos/sessions/' + item.id + '/reconcile', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storeId, resolutionNote: note }),
      });
      const payload = await response.json() as Envelope<unknown>;
      if (!response.ok) throw new Error(payload.error?.message ?? 'Variance review failed.');
      setMessage('Cash variance reviewed and the session closed. The original variance remains recorded.');
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Variance review failed.'); }
    finally { setBusy(''); }
  }

  return <div className="admin-content">
    <div className="admin-title-row">
      <div><p className="eyebrow">STORE OPERATIONS</p><h1>POS cashier sessions</h1><p>Open tills, record opening floats and independently review closing cash variances.</p></div>
      <button className="admin-secondary-button" type="button" onClick={() => void load()} disabled={loading}>Refresh</button>
    </div>
    {error && <p className="admin-error" role="alert">{error}</p>}
    {message && <p className="admin-hint" role="status">{message}</p>}
    {loading ? <p>Loading POS stores…</p> : stores.length === 0 ? <p>No store-scoped POS access is assigned to this staff account. MFA is required.</p> : <>
      <section className="admin-panel">
        <p className="eyebrow">CASHIER SHIFT</p><h2>Open a terminal session</h2>
        <form className="admin-product-form" onSubmit={openSession}>
          <label>Store<select value={storeId} onChange={(event) => { setStoreId(event.target.value); setTerminalId(''); }} required>{stores.map((item) => <option key={item.id} value={item.id}>{item.name} ({item.code})</option>)}</select></label>
          <label>Terminal<select value={terminalId} onChange={(event) => setTerminalId(event.target.value)} required><option value="">Choose terminal</option>{terminals.map((item) => <option key={item.id} value={item.id}>{item.terminalCode} · {item.name}</option>)}</select></label>
          <label>Opening cash float (₹)<input type="number" min="0" step="0.01" value={openingCash} onChange={(event) => setOpeningCash(event.target.value)} required /></label>
          <button className="admin-primary-button" type="submit" disabled={busy !== '' || !terminalId}>{busy === 'open' ? 'Opening…' : 'Open session'}</button>
        </form>
        <p className="admin-hint">A terminal cannot start a new session while a cash variance remains unresolved. Opening a session records an immutable opening cash movement.</p>
      </section>
      <section className="admin-panel">
        <p className="eyebrow">TERMINAL CONFIGURATION</p><h2>Register a store terminal</h2>
        <form className="admin-product-form" onSubmit={createTerminal}>
          <label>Terminal code<input required minLength={2} maxLength={31} value={terminalCode} onChange={(event) => setTerminalCode(event.target.value)} placeholder="FRONT_COUNTER_01" /></label>
          <label>Terminal name<input required minLength={2} maxLength={120} value={terminalName} onChange={(event) => setTerminalName(event.target.value)} placeholder="Front counter" /></label>
          <button className="admin-secondary-button" type="submit" disabled={busy !== '' || !storeId}>{busy === 'terminal' ? 'Creating…' : 'Create terminal'}</button>
        </form>
        <p className="admin-hint">Terminal registration requires the store-scoped POS terminal management permission.</p>
      </section>
      <section className="admin-grid">
        {sessions.length === 0 ? <section className="admin-panel"><p>No open or pending reconciliation sessions for this store.</p></section> : sessions.map((item) => <section className="admin-panel" key={item.id}>
          <p className="eyebrow">{item.terminalCode}</p><h2>{item.status === 'OPEN' ? 'Open session' : 'Variance review required'}</h2>
          <p>Opened: {new Date(item.openedAt).toLocaleString('en-IN')}</p>
          <p>Opening float: {money(item.openingCashMinor)}</p>
          <p>Expected cash: {money(item.expectedCashMinor)}</p>
          {item.status === 'OPEN' ? <div className="admin-product-form">
            <label>Counted closing cash (₹)<input type="number" min="0" step="0.01" value={closingCounts[item.id] ?? ''} onChange={(event) => setClosingCounts((state) => ({ ...state, [item.id]: event.target.value }))} /></label>
            <label>Variance reason (required if different)<textarea rows={2} maxLength={500} value={varianceReasons[item.id] ?? ''} onChange={(event) => setVarianceReasons((state) => ({ ...state, [item.id]: event.target.value }))} /></label>
            <button className="admin-secondary-button" type="button" disabled={busy !== ''} onClick={() => void closeSession(item)}>{busy === item.id ? 'Closing…' : 'Close and reconcile'}</button>
          </div> : <div className="admin-product-form">
            <p>Recorded variance: {money(item.varianceMinor)}</p>
            <label>Independent review note<textarea rows={2} maxLength={500} value={reviewNotes[item.id] ?? ''} onChange={(event) => setReviewNotes((state) => ({ ...state, [item.id]: event.target.value }))} /></label>
            <button className="admin-secondary-button" type="button" disabled={busy !== ''} onClick={() => void reviewVariance(item)}>{busy === item.id ? 'Reviewing…' : 'Review variance and close'}</button>
          </div>}
        </section>)}
      </section>
    </>}
    <p className="admin-hint">This phase implements cashier session and cash variance controls only. POS order creation, cash/card/UPI tenders, refunds, receipts and inventory posting are not enabled; no payment provider is connected.</p>
  </div>;
}
