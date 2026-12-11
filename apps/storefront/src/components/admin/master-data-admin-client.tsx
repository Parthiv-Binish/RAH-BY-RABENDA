'use client';

import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';

type Department = { id: string; code: string; name: string; sortOrder: number; active?: boolean };
type Envelope<T> = { data?: T; error?: { message?: string; fieldErrors?: Record<string, string[]> } };

export function MasterDataAdminClient() {
  const [departments, setDepartments] = useState<Department[]>([]);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [sortOrder, setSortOrder] = useState('0');
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const response = await fetch('/api/admin/master-data/departments', { cache: 'no-store' });
      const payload = await response.json() as Envelope<Department[]>;
      if (!response.ok) throw new Error(payload.error?.message ?? 'Could not load departments');
      setDepartments(payload.data ?? []);
    } catch (cause) { setError((cause as Error).message); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(''); setNotice('');
    try {
      const response = await fetch('/api/admin/master-data/departments', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: code.trim().toUpperCase(), name: name.trim(), sortOrder: Number(sortOrder), reason: reason.trim() }),
      });
      const payload = await response.json() as Envelope<Department>;
      if (!response.ok) throw new Error(payload.error?.message ?? (response.status === 403 ? 'Your account does not have master-data write permission.' : 'Could not create department'));
      setNotice(`Department ${payload.data?.name ?? name} was created and audited.`);
      setCode(''); setName(''); setSortOrder('0'); setReason('');
      await load();
    } catch (cause) { setError((cause as Error).message); }
    finally { setSaving(false); }
  }

  return <div className="admin-content">
    <div className="admin-title-row"><div><p className="eyebrow">GOVERNANCE / REFERENCE DATA</p><h1>Master data</h1><p>Manage the department reference list. Other postal reference data is read-only and maintained from verified source imports.</p></div><button className="admin-secondary-button" type="button" onClick={() => void load()} disabled={loading}>Refresh</button></div>
    {error && <p className="checkout-error" role="alert">{error}</p>}
    {notice && <p className="checkout-notice" role="status">{notice}</p>}
    <section className="admin-panel"><div className="admin-list-heading"><div><p className="eyebrow">REFERENCE TABLE</p><h2>Departments</h2></div><span>{departments.length} active entries</span></div>
      {loading ? <p role="status">Loading departments…</p> : departments.length === 0 ? <p>No active departments were returned.</p> : <div className="admin-table-wrap"><table><thead><tr><th>Code</th><th>Name</th><th>Sort order</th><th>Status</th></tr></thead><tbody>{departments.map((item) => <tr key={item.id}><td>{item.code}</td><td>{item.name}</td><td>{item.sortOrder}</td><td>{item.active === false ? 'Inactive' : 'Active'}</td></tr>)}</tbody></table></div>}
    </section>
    <section className="admin-panel"><p className="eyebrow">CONTROLLED CHANGE</p><h2>Add department</h2><p>Creation requires the global <code>master_data.department.write</code> permission. The API validates and records an audit event.</p>
      <form onSubmit={create} className="admin-form-grid">
        <label>Department code<input required minLength={2} maxLength={32} pattern="[A-Za-z][A-Za-z0-9_]*" value={code} onChange={(event) => setCode(event.target.value.toUpperCase())} placeholder="HOME_LIVING" /></label>
        <label>Department name<input required minLength={2} maxLength={100} value={name} onChange={(event) => setName(event.target.value)} placeholder="Home & Living" /></label>
        <label>Sort order<input type="number" min={0} max={100000} step={1} value={sortOrder} onChange={(event) => setSortOrder(event.target.value)} /></label>
        <label className="admin-form-wide">Reason for change<textarea required minLength={10} maxLength={500} rows={3} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Explain why this department is required." /></label>
        <button className="admin-primary-button" type="submit" disabled={saving}>{saving ? 'CREATING…' : 'CREATE DEPARTMENT'}</button>
      </form>
    </section>
    <p className="admin-hint">This page does not edit countries, states, districts, PIN codes or post offices. Those government-derived reference records remain protected from casual staff edits.</p>
  </div>;
}
