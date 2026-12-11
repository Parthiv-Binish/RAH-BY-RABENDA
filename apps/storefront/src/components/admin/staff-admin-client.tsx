'use client';

import { useCallback, useEffect, useState } from 'react';

type Role = { id: string; code: string; name: string; description: string | null; scopeType: 'GLOBAL' | 'STORE' | 'WAREHOUSE' };
type Grant = { grantId: string; roleId: string; roleCode: string; roleName: string; scopeType: string; scopeId: string | null; expiresAt: string | null };
type Staff = { id: string; issuer: string; subject: string; userStatus: string; employeeCode: string; department: string | null; jobTitle: string | null; roles: Grant[] };
type Envelope<T> = { data?: T; error?: { message?: string } };

export function StaffAdminClient() {
  const [staff, setStaff] = useState<Staff[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [issuer, setIssuer] = useState('');
  const [subject, setSubject] = useState('');
  const [employeeCode, setEmployeeCode] = useState('');
  const [department, setDepartment] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [selectedRoles, setSelectedRoles] = useState<string[]>([]);\n  const [scopeId, setScopeId] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [staffResponse, roleResponse] = await Promise.all([
        fetch('/api/admin/staff', { cache: 'no-store' }),
        fetch('/api/admin/staff/roles', { cache: 'no-store' }),
      ]);
      const staffPayload = await staffResponse.json() as Envelope<Staff[]>;
      const rolePayload = await roleResponse.json() as Envelope<Role[]>;
      if (!staffResponse.ok) throw new Error(staffPayload.error?.message ?? 'Staff directory is unavailable.');
      if (!roleResponse.ok) throw new Error(rolePayload.error?.message ?? 'Role directory is unavailable.');
      setStaff(staffPayload.data ?? []); setRoles(rolePayload.data ?? []);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load staff administration.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      const response = await fetch('/api/admin/staff', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ issuer: issuer.trim(), subject: subject.trim(), employeeCode: employeeCode.trim(),
          department: department.trim() || null, jobTitle: jobTitle.trim() || null,
          roles: selectedRoles.map((roleId) => ({ roleId, scopeId: roles.find((role) => role.id === roleId)?.scopeType === 'GLOBAL' ? null : scopeId.trim() || null })) }) });
      const payload = await response.json() as Envelope<{ employeeCode: string }>;
      if (!response.ok) throw new Error(payload.error?.message ?? 'Staff account could not be created.');
      setMessage(`Staff account ${payload.data?.employeeCode ?? employeeCode} was provisioned.`);
      setIssuer(''); setSubject(''); setEmployeeCode(''); setDepartment(''); setJobTitle(''); setSelectedRoles([]); setScopeId('');
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not create staff account.'); }
    finally { setBusy(false); }
  }

  async function changeStatus(person: Staff, status: 'ACTIVE' | 'SUSPENDED' | 'CLOSED') {
    setBusy(true); setError(''); setMessage('');
    try {
      const response = await fetch(`/api/admin/staff/${person.id}/status`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }) });
      const payload = await response.json() as Envelope<unknown>;
      if (!response.ok) throw new Error(payload.error?.message ?? 'Could not update staff status.');
      setMessage(`${person.employeeCode} status updated.`); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not update staff status.'); }
    finally { setBusy(false); }
  }

  async function revokeRole(person: Staff, grant: Grant) {
    if (!window.confirm(`Remove ${grant.roleName} from ${person.employeeCode}?`)) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const response = await fetch(`/api/admin/staff/${person.id}/roles/${grant.grantId}`, { method: 'DELETE' });
      const payload = await response.json() as Envelope<unknown>;
      if (!response.ok) throw new Error(payload.error?.message ?? 'Could not remove role.');
      setMessage(`${grant.roleName} removed from ${person.employeeCode}.`); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not remove role.'); }
    finally { setBusy(false); }
  }

  return <div className="admin-workspace">
    <section className="admin-panel">
      <div className="admin-list-heading"><div><p className="eyebrow">PEOPLE & ACCESS</p><h1>Staff accounts</h1><p>Provision trusted identity-provider accounts and assign multiple roles.</p></div><button className="admin-secondary-button" onClick={() => void load()} disabled={loading || busy}>Refresh</button></div>
      {error && <p className="customer-auth-error" role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      <form className="admin-form-grid" onSubmit={submit}>
        <h2>Provision a staff account</h2>
        <p className="admin-form-help">Create the user's identity in your OIDC provider first. Copy its exact issuer and subject here. Staff cannot self-register.</p>
        <label>OIDC issuer URL<input type="url" required value={issuer} onChange={(event) => setIssuer(event.target.value)} placeholder="https://identity.example.in" /></label>
        <label>OIDC subject / user ID<input required minLength={1} maxLength={500} value={subject} onChange={(event) => setSubject(event.target.value)} /></label>
        <label>Employee code<input required minLength={2} maxLength={40} pattern="[A-Za-z0-9_-]+" value={employeeCode} onChange={(event) => setEmployeeCode(event.target.value)} /></label>
        <label>Department<input maxLength={120} value={department} onChange={(event) => setDepartment(event.target.value)} /></label>
        <label>Job title<input maxLength={120} value={jobTitle} onChange={(event) => setJobTitle(event.target.value)} /></label>
        <fieldset><legend>Assign roles (multiple allowed)</legend>
          <div className="admin-checkbox-list">{roles.map((role) => <label key={role.id}><input type="checkbox" checked={selectedRoles.includes(role.id)} onChange={(event) => setSelectedRoles((current) => event.target.checked ? [...current, role.id] : current.filter((id) => id !== role.id))} /> <span><strong>{role.name}</strong><small>{role.code} · {role.scopeType}</small></span></label>)}</div>
        </fieldset>
        {selectedRoles.some((id) => roles.find((role) => role.id === id)?.scopeType !== 'GLOBAL') && <label>Store / warehouse scope ID<input required value={scopeId} onChange={(event) => setScopeId(event.target.value)} placeholder="UUID of the assigned store or warehouse" /></label>}
        <button className="admin-primary-button" type="submit" disabled={busy || selectedRoles.length === 0}>{busy ? 'Saving…' : 'Create staff account'}</button>
      </form>
    </section>
    <section className="admin-panel">
      <div className="admin-list-heading"><div><p className="eyebrow">DIRECTORY</p><h2>Existing staff</h2></div><span>{staff.length}</span></div>
      {loading ? <p>Loading staff…</p> : staff.length === 0 ? <p>No staff accounts have been provisioned.</p> : <div className="admin-table-wrap"><table><thead><tr><th>Employee</th><th>Identity</th><th>Roles</th><th>Status</th><th>Actions</th></tr></thead><tbody>
        {staff.map((person) => <tr key={person.id}><td><strong>{person.employeeCode}</strong><small>{person.department ?? 'No department'}{person.jobTitle ? ` · ${person.jobTitle}` : ''}</small></td><td><small>{person.issuer}</small><small>{person.subject}</small></td><td>{person.roles.length ? person.roles.map((grant) => <div key={grant.grantId} className="admin-role-chip"><span>{grant.roleName}</span><button type="button" disabled={busy} aria-label={`Remove ${grant.roleName}`} onClick={() => void revokeRole(person, grant)}>×</button></div>) : 'No roles'}</td><td>{person.userStatus}</td><td><select aria-label={`Status for ${person.employeeCode}`} value={person.userStatus} disabled={busy || person.userStatus === 'CLOSED'} onChange={(event) => void changeStatus(person, event.target.value as 'ACTIVE' | 'SUSPENDED' | 'CLOSED')}><option value="ACTIVE">Active</option><option value="SUSPENDED">Suspended</option><option value="CLOSED">Closed</option></select></td></tr>)}
      </tbody></table></div>}
    </section>
  </div>;
}
