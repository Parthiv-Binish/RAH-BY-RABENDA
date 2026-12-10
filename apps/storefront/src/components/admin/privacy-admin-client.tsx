'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';

type CaseItem = { id: string; requestNumber: string; requestType: string; status: string; verificationStatus: string; assignedTo: string | null; dueAt: string | null; receivedAt: string; resolvedAt: string | null };
type EventItem = { eventType: string; fromStatus: string | null; toStatus: string | null; note: string | null; createdAt: string };
type Detail = CaseItem & { details: string | null; events: EventItem[] };
type StaffOption = { id: string; employeeCode: string; department: string | null; jobTitle: string | null };
type DeletionJob = { id: string; jobType: string; status: string; dryRun: boolean; resultSummary: Record<string, unknown>; createdAt: string; completedAt: string | null };
type Envelope<T> = { data?: T; error?: { code?: string; message?: string } };

function date(value: string) {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? '—' : parsed.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

export function PrivacyAdminClient() {
  const router = useRouter();
  const [items, setItems] = useState<CaseItem[]>([]);
  const [selected, setSelected] = useState<Detail | null>(null);
  const [staff, setStaff] = useState<StaffOption[]>([]);
  const [deletionJobs, setDeletionJobs] = useState<DeletionJob[]>([]);
  const [deletionJobType, setDeletionJobType] = useState<'DELETE' | 'ANONYMIZE' | 'PROCESSOR_PROPAGATION'>('DELETE');
  const [deletionNote, setDeletionNote] = useState('Preview requested for privacy case review; no records will be changed.');
  const [canManage, setCanManage] = useState(false);
  const [assignedTo, setAssignedTo] = useState('');
  const [assignmentNote, setAssignmentNote] = useState('Case ownership assigned by privacy administrator');
  const [verificationStatus, setVerificationStatus] = useState<'VERIFIED' | 'FAILED'>('VERIFIED');
  const [verificationNote, setVerificationNote] = useState('');
  const [nextStatus, setNextStatus] = useState<'IN_PROGRESS' | 'COMPLETED' | 'REJECTED' | 'CANCELLED'>('IN_PROGRESS');
  const [resolutionNote, setResolutionNote] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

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
      const staffResponse = await fetch('/api/admin/privacy/staff', { cache: 'no-store' });
      if (staffResponse.ok) {
        const staffPayload = await staffResponse.json() as Envelope<StaffOption[]>;
        setStaff(staffPayload.data ?? []);
        setCanManage(true);
      } else {
        setCanManage(false);
        setStaff([]);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load privacy cases.');
    } finally { setLoading(false); }
  }, [router]);

  useEffect(() => { void load(); }, [load]);

  async function openCase(requestNumber: string) {
    setError('');
    setMessage('');
    try {
      const response = await fetch('/api/admin/privacy/requests/' + encodeURIComponent(requestNumber), { cache: 'no-store' });
      const payload = await response.json() as Envelope<Detail>;
      if (!response.ok || !payload.data) throw new Error(payload.error?.message ?? 'Privacy case could not be loaded.');
      setSelected(payload.data);
      const jobsResponse = await fetch('/api/admin/privacy/requests/' + encodeURIComponent(requestNumber) + '/deletion-jobs', { cache: 'no-store' });
      const jobsPayload = await jobsResponse.json() as Envelope<DeletionJob[]>;
      setDeletionJobs(jobsResponse.ok ? jobsPayload.data ?? [] : []);
      setAssignedTo(payload.data.assignedTo ?? '');
      setNextStatus(payload.data.status === 'IN_PROGRESS' ? 'COMPLETED' : 'IN_PROGRESS');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load privacy case.');
    }
  }

  async function mutate(action: 'assign' | 'verify' | 'status', body: unknown) {
    if (!selected) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const response = await fetch('/api/admin/privacy/requests/' + encodeURIComponent(selected.requestNumber) + '/' + action, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store',
      });
      const payload = await response.json() as Envelope<Record<string, unknown>>;
      if (!response.ok) throw new Error(payload.error?.message ?? 'Privacy workflow update failed.');
      setMessage('Privacy case update recorded in the audit history.');
      await openCase(selected.requestNumber);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Privacy workflow update failed.');
    } finally { setBusy(false); }
  }

  async function createDeletionPreview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selected) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const response = await fetch('/api/admin/privacy/requests/' + encodeURIComponent(selected.requestNumber) + '/deletion-jobs/preview', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jobType: deletionJobType, note: deletionNote }), cache: 'no-store' });
      const payload = await response.json() as Envelope<{ jobId: string }>;
      if (!response.ok) throw new Error(payload.error?.message ?? 'Deletion preview could not be created.');
      setMessage('Dry-run preview recorded. No customer data or processor records were deleted or changed.');
      await openCase(selected.requestNumber);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Deletion preview failed.'); } finally { setBusy(false); }
  }
  async function assign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await mutate('assign', { assignedTo: assignedTo || null, note: assignmentNote });
  }
  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await mutate('verify', { verificationStatus, note: verificationNote });
    setVerificationNote('');
  }
  async function changeStatus(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await mutate('status', { status: nextStatus, resolutionNote });
    setResolutionNote('');
  }

  return <div className="admin-content">
    <div className="admin-title-row">
      <div><p className="eyebrow">DATA RIGHTS & CUSTOMER CARE</p><h1>Privacy request cases</h1><p>Restricted staff view of customer-submitted privacy requests and their recorded history.</p></div>
      <button className="admin-secondary-button" type="button" onClick={() => void load()} disabled={loading}>Refresh</button>
    </div>
    {error && <p className="admin-error" role="alert">{error}</p>}
    {message && <p className="admin-hint" role="status">{message}</p>}
    {loading ? <p>Loading privacy cases…</p> : items.length === 0 ? <p>No privacy requests are available.</p> : (
      <div className="admin-grid">
        <section className="admin-panel admin-product-list">
          <div className="admin-list-heading"><div><p className="eyebrow">CASE REGISTER</p><h2>Requests</h2></div><span>{items.length}</span></div>
          <div className="admin-table-wrap"><table><thead><tr><th>Reference</th><th>Type</th><th>Status</th><th>Received</th></tr></thead><tbody>
            {items.map((item) => <tr key={item.id}><td><button className="admin-back-link" type="button" onClick={() => void openCase(item.requestNumber)}>{item.requestNumber}</button></td><td>{item.requestType}</td><td>{item.status}<small>{item.verificationStatus}</small>{item.assignedTo && <small>Assigned</small>}</td><td>{date(item.receivedAt)}</td></tr>)}
          </tbody></table></div>
        </section>
        {selected && <section className="admin-panel">
          <p className="eyebrow">CASE DETAIL</p><h2>{selected.requestNumber}</h2>
          <p><strong>{selected.requestType}</strong> · {selected.status} · {selected.verificationStatus}</p>
          <p>Received: {date(selected.receivedAt)}</p>
          {selected.dueAt && <p>Due: {date(selected.dueAt)}</p>}
          {selected.resolvedAt && <p>Resolved: {date(selected.resolvedAt)}</p>}
          <h3>Customer description</h3><p>{selected.details || 'No additional details supplied.'}</p>
          {canManage && !['COMPLETED','REJECTED','CANCELLED'].includes(selected.status) && <div className="admin-grid">
            <form className="admin-panel" onSubmit={assign}>
              <h3>Case assignment</h3>
              <label>Assigned staff member<select value={assignedTo} onChange={(event) => setAssignedTo(event.target.value)}><option value="">Unassigned</option>{staff.map((person) => <option key={person.id} value={person.id}>{person.employeeCode}{person.department ? ' · ' + person.department : ''}</option>)}</select></label>
              <label>Audit note<input value={assignmentNote} onChange={(event) => setAssignmentNote(event.target.value)} minLength={3} maxLength={500} required /></label>
              <button className="admin-primary-button" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save assignment'}</button>
            </form>
            <form className="admin-panel" onSubmit={verify}>
              <h3>Requester verification</h3>
              <label>Verification result<select value={verificationStatus} onChange={(event) => setVerificationStatus(event.target.value as 'VERIFIED' | 'FAILED')}><option value="VERIFIED">Verified</option><option value="FAILED">Failed</option></select></label>
              <label>Verification evidence note<input value={verificationNote} onChange={(event) => setVerificationNote(event.target.value)} minLength={5} maxLength={500} required /></label>
              <button className="admin-primary-button" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Record verification'}</button>
            </form>
            <form className="admin-panel" onSubmit={changeStatus}>
              <h3>Case status</h3>
              <label>Next status<select value={nextStatus} onChange={(event) => setNextStatus(event.target.value as typeof nextStatus)}><option value="IN_PROGRESS">In progress</option><option value="COMPLETED">Completed</option><option value="REJECTED">Rejected</option><option value="CANCELLED">Cancelled</option></select></label>
              <label>Resolution / transition note<textarea value={resolutionNote} onChange={(event) => setResolutionNote(event.target.value)} minLength={10} maxLength={2000} required rows={4} /></label>
              <button className="admin-primary-button" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Update case status'}</button>
              {selected.requestType === 'ERASURE' && <p className="admin-hint">Erasure cases cannot be completed until a non-dry-run deletion job is recorded as completed. No deletion is triggered by this screen.</p>}
            </form>
          </div>}
          {selected.requestType === 'ERASURE' && canManage && !['COMPLETED','REJECTED','CANCELLED'].includes(selected.status) && <section className="admin-panel" aria-labelledby="deletion-preview-heading">
            <p className="eyebrow">PRIVACY FULFILMENT · SAFE MODE</p><h3 id="deletion-preview-heading">Deletion / anonymisation preview</h3>
            <p className="admin-hint">Creates an auditable dry-run record only. It does not delete or anonymise customer data, contact processors, or satisfy the erasure completion gate.</p>
            <form className="admin-product-form" onSubmit={createDeletionPreview}>
              <label>Preview operation<select value={deletionJobType} onChange={(event) => setDeletionJobType(event.target.value as typeof deletionJobType)}><option value="DELETE">Deletion assessment</option><option value="ANONYMIZE">Anonymisation assessment</option><option value="PROCESSOR_PROPAGATION">Processor propagation assessment</option></select></label>
              <label>Audit note<textarea required minLength={10} maxLength={500} rows={3} value={deletionNote} onChange={(event) => setDeletionNote(event.target.value)} /></label>
              <button className="admin-secondary-button" type="submit" disabled={busy || selected.status !== 'IN_PROGRESS' || selected.verificationStatus !== 'VERIFIED' || !selected.assignedTo}>Create dry-run preview</button>
            </form>
            {deletionJobs.length > 0 && <div><h4>Recorded deletion jobs</h4><ul>{deletionJobs.map((job) => <li key={job.id}><strong>{job.jobType}</strong> · {job.status} · {job.dryRun ? 'Dry run only' : 'Execution job'} · {date(job.createdAt)}</li>)}</ul></div>}
          </section>}
          <h3>Recorded history</h3>
          {selected.events.length === 0 ? <p>No case events recorded.</p> : <ol>{selected.events.map((event, index) => <li key={index}><strong>{event.eventType}</strong> · {date(event.createdAt)}<p>{event.fromStatus ?? '—'} → {event.toStatus ?? '—'}</p>{event.note && <p>{event.note}</p>}</li>)}</ol>}
        </section>}
      </div>
    )}
    <p className="admin-hint">Verify requester identity before fulfilling access, correction or erasure requests. Do not place identity documents or unnecessary personal data in case notes. Erasure completion is blocked until a verified non-dry-run deletion job exists. Legal, retention and grievance contact approvals remain external release gates.</p>
  </div>;
}
