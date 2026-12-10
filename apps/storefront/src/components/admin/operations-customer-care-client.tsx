'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';

type SupportTicket = { id: string; ticketNumber: string; subject: string; category: string; priority: string; status: string; receivedAt: string; acknowledgedAt?: string | null; acknowledgementOverdue?: boolean; resolutionOverdue?: boolean };
type SupportMessage = { id: string; senderType: string; body: string; internalNote: boolean; createdAt: string };
type SupportDetail = SupportTicket & { messages: SupportMessage[]; acknowledgedAt: string | null };
type ReturnRequest = { returnRequestId: string; returnNumber: string; orderNumber: string; reason: string; status: string; requestedAt: string; itemCount: number };
type ReturnDetail = ReturnRequest & { items: Array<{ returnItemId: string; sku: string; productName: string; quantity: number; disposition: string | null }> };
type Cancellation = { requestId: string; orderNumber: string; orderStatus: string; paymentStatus: string; grandTotalMinor: string; reason: string; status: string; requestedAt: string };
type InspectionDraft = { result: '' | 'PASS' | 'FAIL' | 'CONDITIONAL'; disposition: '' | 'RESTOCK' | 'QUARANTINE' | 'REPAIR' | 'WRITE_OFF'; conditionNotes: string };
type Envelope<T> = { data?: T; error?: { message?: string } };

function date(value: string) {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? '—' : parsed.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

async function getData<T>(path: string): Promise<T> {
  const response = await fetch(path, { cache: 'no-store' });
  const payload = await response.json().catch(() => ({})) as Envelope<T>;
  if (!response.ok) throw new Error(payload.error?.message ?? 'Queue request failed');
  return payload.data as T;
}
async function sendData<T>(path: string, method: 'POST' | 'PATCH', body: unknown): Promise<T> {
  const response = await fetch(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store' });
  const payload = await response.json().catch(() => ({})) as Envelope<T>;
  if (!response.ok) throw new Error(payload.error?.message ?? 'Workflow action failed');
  return payload.data as T;
}

export function OperationsCustomerCareClient() {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [returns, setReturns] = useState<ReturnRequest[]>([]);
  const [cancellations, setCancellations] = useState<Cancellation[]>([]);
  const [ticket, setTicket] = useState<SupportDetail | null>(null);
  const [returnCase, setReturnCase] = useState<ReturnDetail | null>(null);
  const [inspection, setInspection] = useState<Record<string, InspectionDraft>>({});
  const [ackMessage, setAckMessage] = useState('');
  const [replyMessage, setReplyMessage] = useState('');
  const [internalNote, setInternalNote] = useState(false);
  const [ticketStatus, setTicketStatus] = useState('PENDING_INTERNAL');
  const [ticketReason, setTicketReason] = useState('');
  const [decisionNote, setDecisionNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setError('');
    const results = await Promise.allSettled([
      getData<SupportTicket[]>('/api/admin/operations/support/tickets?limit=100'),
      getData<ReturnRequest[]>('/api/admin/operations/returns'),
      getData<Cancellation[]>('/api/admin/operations/orders/cancellations'),
    ]);
    setTickets(results[0].status === 'fulfilled' ? results[0].value : []);
    setReturns(results[1].status === 'fulfilled' ? results[1].value : []);
    setCancellations(results[2].status === 'fulfilled' ? results[2].value : []);
    const failures = results.filter((result) => result.status === 'rejected').length;
    if (failures) setError('One or more customer-care queues are unavailable to this staff role or service configuration.');
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function openTicket(id: string) {
    setError(''); setNotice('');
    try {
      const detail = await getData<SupportDetail>('/api/admin/operations/support/tickets/' + encodeURIComponent(id));
      setTicket(detail); setTicketStatus(detail.status); setTicketReason('');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load support ticket.'); }
  }
  async function openReturn(id: string) {
    setError(''); setNotice('');
    try {
      const detail = await getData<ReturnDetail>('/api/admin/operations/returns/' + encodeURIComponent(id));
      setReturnCase(detail);
      setInspection(Object.fromEntries(detail.items.map((item) => [item.returnItemId, { result: '', disposition: '', conditionNotes: '' }])));
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load return case.'); }
  }
  async function action(fn: () => Promise<void>) {
    setBusy(true); setError(''); setNotice('');
    try { await fn(); await load(); setNotice('Action recorded successfully.'); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Workflow action failed.'); }
    finally { setBusy(false); }
  }

  async function acknowledge(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!ticket) return;
    await action(async () => {
      await sendData('/api/admin/operations/support/tickets/' + ticket.id + '/acknowledge', 'POST', { message: ackMessage });
      setAckMessage(''); await openTicket(ticket.id);
    });
  }
  async function reply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!ticket) return;
    await action(async () => {
      await sendData('/api/admin/operations/support/tickets/' + ticket.id + '/messages', 'POST', { message: replyMessage, internalNote });
      setReplyMessage(''); await openTicket(ticket.id);
    });
  }
  async function changeTicketStatus(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!ticket) return;
    await action(async () => {
      await sendData('/api/admin/operations/support/tickets/' + ticket.id + '/status', 'PATCH', { status: ticketStatus, reason: ticketReason });
      setTicketReason(''); await openTicket(ticket.id);
    });
  }
  async function decideReturn(decision: 'APPROVE' | 'REJECT') {
    if (!returnCase) return;
    await action(async () => {
      await sendData('/api/admin/operations/returns/' + returnCase.returnRequestId + '/decision', 'POST', { decision, note: decisionNote });
      setDecisionNote(''); await openReturn(returnCase.returnRequestId);
    });
  }
  async function receiveReturn() {
    if (!returnCase) return;
    await action(async () => {
      await sendData('/api/admin/operations/returns/' + returnCase.returnRequestId + '/receive', 'POST', {});
      await openReturn(returnCase.returnRequestId);
    });
  }
  async function inspectReturn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!returnCase) return;
    const items = returnCase.items.map((item) => ({ returnItemId: item.returnItemId, result: inspection[item.returnItemId]?.result, disposition: inspection[item.returnItemId]?.disposition, conditionNotes: inspection[item.returnItemId]?.conditionNotes || undefined }));
    if (items.some((item) => !item.result || !item.disposition)) { setError('Record an inspection result and disposition for every returned item.'); return; }
    await action(async () => {
      await sendData('/api/admin/operations/returns/' + returnCase.returnRequestId + '/inspect', 'POST', { items });
      await openReturn(returnCase.returnRequestId);
    });
  }
  function updateInspectionItem(returnItemId: string, patch: Partial<InspectionDraft>) {
    setInspection((current) => {
      const previous = current[returnItemId] ?? { result: '', disposition: '', conditionNotes: '' };
      return {
        ...current,
        [returnItemId]: {
          result: patch.result ?? previous.result,
          disposition: patch.disposition ?? previous.disposition,
          conditionNotes: patch.conditionNotes ?? previous.conditionNotes,
        },
      };
    });
  }

  async function decideCancellation(requestId: string, decision: 'APPROVE' | 'REJECT') {
    await action(async () => {
      await sendData('/api/admin/operations/orders/cancellations/' + requestId + '/decision', 'POST', { decision, resolutionNote: decisionNote });
      setDecisionNote('');
    });
  }

  return <section className="admin-content">
    <div className="admin-title-row"><div><p className="eyebrow">SERVICE & AFTER-SALES</p><h2>Customer-care workflows</h2><p>Permission-checked staff actions for support, returns and cancellation cases.</p></div><button className="admin-secondary-button" type="button" onClick={() => void load()} disabled={busy}>Refresh queues</button></div>
    {error && <p className="admin-error" role="alert">{error}</p>}{notice && <p className="admin-hint" role="status">{notice}</p>}
    <div className="admin-grid">
      <section className="admin-panel"><h3>Support tickets ({tickets.length})</h3>{tickets.map((item) => <button className="admin-back-link" type="button" key={item.id} onClick={() => void openTicket(item.id)}>{item.ticketNumber} · {item.subject} · {item.status}</button>)}{tickets.length === 0 && <p>No open support tickets.</p>}</section>
      <section className="admin-panel"><h3>Return requests ({returns.length})</h3>{returns.map((item) => <button className="admin-back-link" type="button" key={item.returnRequestId} onClick={() => void openReturn(item.returnRequestId)}>{item.returnNumber} · {item.orderNumber} · {item.status}</button>)}{returns.length === 0 && <p>No open return requests.</p>}</section>
      <section className="admin-panel"><h3>Cancellation requests ({cancellations.length})</h3>{cancellations.map((item) => <article key={item.requestId}><strong>{item.orderNumber}</strong><p>{item.reason} · {item.paymentStatus} · {item.status}</p><label>Decision note<input value={decisionNote} onChange={(event) => setDecisionNote(event.target.value)} minLength={3} maxLength={500} /></label><div className="admin-actions"><button type="button" className="admin-primary-button" disabled={busy || decisionNote.trim().length < 3} onClick={() => void decideCancellation(item.requestId, 'APPROVE')}>Approve</button><button type="button" className="admin-secondary-button" disabled={busy || decisionNote.trim().length < 3} onClick={() => void decideCancellation(item.requestId, 'REJECT')}>Reject</button></div></article>)}{cancellations.length === 0 && <p>No open cancellation requests.</p>}</section>
    </div>
    {ticket && <section className="admin-panel"><p className="eyebrow">SUPPORT CASE</p><h3>{ticket.ticketNumber} · {ticket.subject}</h3><p>{ticket.category} · {ticket.priority} · {ticket.status}</p>
      <h4>Conversation</h4>{ticket.messages.map((item) => <article key={item.id}><strong>{item.senderType}{item.internalNote ? ' · Internal note' : ''}</strong><p>{item.body}</p><small>{date(item.createdAt)}</small></article>)}
      {!ticket.acknowledgedAt && <form onSubmit={acknowledge}><label>Acknowledgement to customer<textarea required minLength={10} maxLength={1500} value={ackMessage} onChange={(event) => setAckMessage(event.target.value)} /></label><button className="admin-primary-button" type="submit" disabled={busy}>Acknowledge ticket</button></form>}
      {ticket.status !== 'CLOSED' && <form onSubmit={reply}><label>Reply / internal note<textarea required minLength={1} maxLength={4000} value={replyMessage} onChange={(event) => setReplyMessage(event.target.value)} /></label><label><input type="checkbox" checked={internalNote} onChange={(event) => setInternalNote(event.target.checked)} /> Internal note (not visible to customer)</label><button className="admin-primary-button" type="submit" disabled={busy}>Add message</button></form>}
      {ticket.status !== 'CLOSED' && <form onSubmit={changeTicketStatus}><label>Ticket status<select value={ticketStatus} onChange={(event) => setTicketStatus(event.target.value)}>{['OPEN','PENDING_CUSTOMER','PENDING_INTERNAL','RESOLVED','CLOSED'].map((value) => <option key={value}>{value}</option>)}</select></label><label>Reason<input required minLength={3} maxLength={500} value={ticketReason} onChange={(event) => setTicketReason(event.target.value)} /></label><button className="admin-secondary-button" type="submit" disabled={busy}>Update ticket status</button></form>}
    </section>}
    {returnCase && <section className="admin-panel"><p className="eyebrow">RETURN CASE</p><h3>{returnCase.returnNumber} · {returnCase.orderNumber}</h3><p>{returnCase.reason} · {returnCase.status}</p>
      <ul>{returnCase.items.map((item) => <li key={item.returnItemId}>{item.productName} · {item.sku} × {item.quantity}</li>)}</ul>
      {returnCase.status === 'REQUESTED' && <div><label>Decision note<input minLength={3} maxLength={500} value={decisionNote} onChange={(event) => setDecisionNote(event.target.value)} /></label><div className="admin-actions"><button className="admin-primary-button" type="button" disabled={busy || decisionNote.trim().length < 3} onClick={() => void decideReturn('APPROVE')}>Approve return</button><button className="admin-secondary-button" type="button" disabled={busy || decisionNote.trim().length < 3} onClick={() => void decideReturn('REJECT')}>Reject return</button></div></div>}
      {returnCase.status === 'APPROVED' && <button className="admin-primary-button" type="button" disabled={busy} onClick={() => void receiveReturn()}>Mark package received</button>}
      {returnCase.status === 'RECEIVED' && <form onSubmit={inspectReturn}><h4>Item inspection</h4>{returnCase.items.map((item) => <fieldset key={item.returnItemId}><legend>{item.productName} · {item.sku} × {item.quantity}</legend>
        <label>Inspection result<select required value={inspection[item.returnItemId]?.result ?? ''} onChange={(event) => updateInspectionItem(item.returnItemId, { result: event.target.value as InspectionDraft['result'] })}><option value="">Choose result</option><option value="PASS">Pass</option><option value="FAIL">Fail</option><option value="CONDITIONAL">Conditional</option></select></label>
        <label>Disposition<select required value={inspection[item.returnItemId]?.disposition ?? ''} onChange={(event) => updateInspectionItem(item.returnItemId, { disposition: event.target.value as InspectionDraft['disposition'] })}><option value="">Choose disposition</option><option value="RESTOCK">Restock</option><option value="QUARANTINE">Quarantine</option><option value="REPAIR">Repair</option><option value="WRITE_OFF">Write off</option></select></label>
        <label>Condition notes<input maxLength={500} value={inspection[item.returnItemId]?.conditionNotes ?? ''} onChange={(event) => updateInspectionItem(item.returnItemId, { conditionNotes: event.target.value })} /></label>
      </fieldset>)}<button className="admin-primary-button" type="submit" disabled={busy}>Submit inspection</button></form>}
    </section>}
    <p className="admin-hint">Refunds remain separate from return inspection and require payment-provider reconciliation. Cancellation approvals may remain pending if a captured payment needs a refund. No courier provider is connected.</p>
  </section>;
}
