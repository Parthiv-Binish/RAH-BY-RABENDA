'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';

type Envelope<T> = { data?: T; error?: { message?: string } };
type Warehouse = { id: string; code: string; name: string };
type PostalCode = { id: string; code: string; state: string; district: string };
type PostOffice = { id: string; name: string; city: string; district: string; state: string };
type Profile = { warehouseId: string; pickupPostOfficeId: string; pickupPostalCode?: string; pickupPostOffice?: string; addressLine1: string; addressLine2?: string | null; contactName: string; contactPhone: string; active: boolean };

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body) headers.set('Content-Type', 'application/json');
  const response = await fetch(url, { ...init, headers, cache: 'no-store' });
  const payload = await response.json().catch(() => ({})) as Envelope<T>;
  if (!response.ok) {
    const error = new Error(payload.error?.message ?? `Request failed (${response.status})`);
    (error as Error & { status?: number }).status = response.status;
    throw error;
  }
  return payload.data as T;
}

export function WarehouseShippingAdminClient() {
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [warehouseId, setWarehouseId] = useState('');
  const [profile, setProfile] = useState<Profile | null>(null);
  const [postalQuery, setPostalQuery] = useState('');
  const [postalCodes, setPostalCodes] = useState<PostalCode[]>([]);
  const [postOffices, setPostOffices] = useState<PostOffice[]>([]);
  const [postOfficeId, setPostOfficeId] = useState('');
  const [addressLine1, setAddressLine1] = useState('');
  const [addressLine2, setAddressLine2] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [active, setActive] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadWarehouses = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const rows = await api<Warehouse[]>('/api/admin/operations/inventory/warehouses');
      setWarehouses(rows);
      if (rows[0]) setWarehouseId((current) => current || rows[0]!.id);
    } catch (cause) { setError((cause as Error).message); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void loadWarehouses(); }, [loadWarehouses]);

  useEffect(() => {
    if (!warehouseId) { setProfile(null); return; }
    let activeRequest = true;
    setError(''); setNotice('');
    api<Profile>(`/api/admin/operations/warehouses/${encodeURIComponent(warehouseId)}/shipping-profile`)
      .then((value) => {
        if (!activeRequest) return;
        setProfile(value); setPostOfficeId(value.pickupPostOfficeId);
        setAddressLine1(value.addressLine1); setAddressLine2(value.addressLine2 ?? '');
        setContactName(value.contactName); setContactPhone(value.contactPhone); setActive(value.active);
        setPostalQuery(value.pickupPostalCode ?? '');
      })
      .catch((cause) => {
        if (!activeRequest) return;
        if ((cause as Error & { status?: number }).status === 404) {
          setProfile(null); setPostOfficeId(''); setAddressLine1(''); setAddressLine2(''); setContactName(''); setContactPhone(''); setActive(true); setPostalQuery('');
        } else setError((cause as Error).message);
      });
    return () => { activeRequest = false; };
  }, [warehouseId]);

  async function searchPostalCodes() {
    setError('');
    if (!/^\d{3,6}$/.test(postalQuery)) { setError('Enter at least three digits of an Indian PIN code.'); return; }
    try { setPostalCodes(await api<PostalCode[]>(`/api/admin/master-data/postal-codes?q=${encodeURIComponent(postalQuery)}`)); }
    catch (cause) { setError((cause as Error).message); }
  }

  async function choosePostalCode(id: string) {
    setError(''); setPostOfficeId(''); setPostOffices([]);
    try {
      const rows = await api<PostOffice[]>(`/api/admin/master-data/postal-codes/${encodeURIComponent(id)}/post-offices`);
      setPostOffices(rows);
    } catch (cause) { setError((cause as Error).message); }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!warehouseId || !postOfficeId) { setError('Choose a warehouse and a valid delivery post office.'); return; }
    setSaving(true); setError(''); setNotice('');
    try {
      const result = await api<Profile>(`/api/admin/operations/warehouses/${encodeURIComponent(warehouseId)}/shipping-profile`, {
        method: 'PUT',
        body: JSON.stringify({ pickupPostOfficeId: postOfficeId, addressLine1, ...(addressLine2.trim() ? { addressLine2: addressLine2.trim() } : {}), contactName, contactPhone, active }),
      });
      setProfile(result); setNotice('Warehouse shipping profile saved and audited.');
    } catch (cause) { setError((cause as Error).message); }
    finally { setSaving(false); }
  }

  return <div className="admin-content">
    <div className="admin-title-row"><div><p className="eyebrow">FULFILMENT / WAREHOUSE CONFIGURATION</p><h1>Warehouse pickup profiles</h1><p>Configure verified pickup post offices and contact details used by shipping workflows.</p></div><button type="button" className="admin-secondary-button" onClick={() => void loadWarehouses()} disabled={loading}>Refresh</button></div>
    {error && <p role="alert" className="checkout-error">{error}</p>}
    {notice && <p role="status" className="checkout-notice">{notice}</p>}
    <section className="admin-panel">
      <label>Warehouse<select value={warehouseId} onChange={(event) => setWarehouseId(event.target.value)} disabled={loading}><option value="">Select warehouse</option>{warehouses.map((item) => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}</select></label>
      {loading && <p role="status">Loading warehouses…</p>}
      {!loading && warehouses.length === 0 && <p>No warehouses are available in your MFA-verified inventory scope.</p>}
      {warehouseId && <form className="admin-form-grid" onSubmit={save}>
        <div className="admin-form-wide"><h2>{profile ? 'Edit pickup profile' : 'Create pickup profile'}</h2><p>Postal locations are selected from the verified Indian post-office reference dataset.</p></div>
        <label>PIN code<input inputMode="numeric" pattern="[0-9]{3,6}" minLength={3} maxLength={6} value={postalQuery} onChange={(event) => setPostalQuery(event.target.value)} placeholder="Enter PIN code" /></label>
        <button className="admin-secondary-button" type="button" onClick={() => void searchPostalCodes()}>Find PIN code</button>
        {postalCodes.length > 0 && <label className="admin-form-wide">Matching postal codes<select defaultValue="" onChange={(event) => { const value = event.target.value; if (value) void choosePostalCode(value); }}><option value="">Choose a PIN</option>{postalCodes.map((item) => <option key={item.id} value={item.id}>{item.code} · {item.district}, {item.state}</option>)}</select></label>}
        {postOffices.length > 0 && <label className="admin-form-wide">Pickup post office<select required value={postOfficeId} onChange={(event) => setPostOfficeId(event.target.value)}><option value="">Select post office</option>{postOffices.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.city}, {item.district}</option>)}</select></label>}
        {profile?.pickupPostOffice && <p className="admin-form-wide">Current pickup location: {profile.pickupPostOffice} · {profile.pickupPostalCode}</p>}
        <label>Pickup address line 1<input required minLength={5} maxLength={240} value={addressLine1} onChange={(event) => setAddressLine1(event.target.value)} /></label>
        <label>Pickup address line 2 (optional)<input maxLength={240} value={addressLine2} onChange={(event) => setAddressLine2(event.target.value)} /></label>
        <label>Contact person<input required minLength={2} maxLength={120} value={contactName} onChange={(event) => setContactName(event.target.value)} /></label>
        <label>Contact phone<input required pattern="\+?[1-9][0-9]{9,14}" value={contactPhone} onChange={(event) => setContactPhone(event.target.value)} placeholder="+919876543210" /></label>
        <label className="admin-form-wide"><input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} /> Profile active</label>
        <button className="admin-primary-button" type="submit" disabled={saving || !postOfficeId}>{saving ? 'SAVING…' : 'SAVE PICKUP PROFILE'}</button>
      </form>}
    </section>
    <p className="admin-hint">The API enforces warehouse-scoped read/manage permissions, validates active Indian delivery post offices and records an audit event. Saving a pickup profile does not book a courier or create a shipment.</p>
  </div>;
}
