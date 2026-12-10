'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';

type Order = { id: string; orderNumber: string; orderStatus: string; paymentStatus: string; fulfilmentStatus: string };
type Shipment = { id: string; shipmentNumber: string; orderId: string; orderNumber: string; courierCode: string; trackingNumber: string | null; status: string; createdAt: string };
type Envelope<T> = { data?: T; error?: { message?: string } };
const transitions: Record<string, string[]> = {
  CREATED: ['PICKUP_SCHEDULED','CANCELLED'],
  PICKUP_SCHEDULED: ['PICKED_UP','CANCELLED'],
  PICKED_UP: ['IN_TRANSIT','DELIVERY_FAILED','RTO_INITIATED'],
  IN_TRANSIT: ['OUT_FOR_DELIVERY','DELIVERY_FAILED','RTO_INITIATED'],
  OUT_FOR_DELIVERY: ['DELIVERED','DELIVERY_FAILED','RTO_INITIATED'],
  DELIVERY_FAILED: ['OUT_FOR_DELIVERY','RTO_INITIATED'],
  RTO_INITIATED: ['RTO_RECEIVED'],
  RTO_RECEIVED: [],
  DELIVERED: [],
  CANCELLED: [],
};
function date(value: string) { const parsed = new Date(value); return Number.isNaN(parsed.getTime()) ? '—' : parsed.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }); }

async function getData<T>(path: string): Promise<T> {
  const response = await fetch(path, { cache: 'no-store' });
  const payload = await response.json().catch(() => ({})) as Envelope<T>;
  if (!response.ok) throw new Error(payload.error?.message ?? 'Shipment queue unavailable');
  return payload.data as T;
}
async function send<T>(path: string, method: 'POST' | 'PATCH', body: unknown): Promise<T> {
  const response = await fetch(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store' });
  const payload = await response.json().catch(() => ({})) as Envelope<T>;
  if (!response.ok) throw new Error(payload.error?.message ?? 'Shipment action failed');
  return payload.data as T;
}

export function OperationsShipmentClient() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [orderId, setOrderId] = useState('');
  const [courierCode, setCourierCode] = useState('MANUAL');
  const [trackingNumber, setTrackingNumber] = useState('');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [nextStatus, setNextStatus] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setError('');
    const results = await Promise.allSettled([
      getData<Order[]>('/api/admin/operations/orders'),
      getData<Shipment[]>('/api/admin/operations/shipments'),
    ]);
    setOrders(results[0].status === 'fulfilled' ? results[0].value : []);
    setShipments(results[1].status === 'fulfilled' ? results[1].value : []);
    if (results.some((result) => result.status === 'rejected')) setError('Shipment or order queue is unavailable to this staff role.');
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function createShipment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      const result = await send<{ shipmentNumber: string }>('/api/admin/operations/shipments/' + orderId, 'POST', {
        courierCode, ...(trackingNumber.trim() ? { trackingNumber: trackingNumber.trim() } : {}),
      });
      setNotice('Manual shipment record created: ' + result.shipmentNumber);
      setTrackingNumber(''); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not create shipment.'); }
    finally { setBusy(false); }
  }

  async function updateShipment(shipment: Shipment) {
    const status = nextStatus[shipment.id];
    if (!status) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await send('/api/admin/operations/shipments/' + shipment.id + '/status', 'PATCH', {
        status, ...(location.trim() ? { location: location.trim() } : {}), ...(description.trim() ? { description: description.trim() } : {}),
      });
      setNotice(shipment.shipmentNumber + ' updated to ' + status);
      setNextStatus((current) => ({ ...current, [shipment.id]: '' }));
      setLocation(''); setDescription(''); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not update shipment.'); }
    finally { setBusy(false); }
  }

  const shippableOrders = orders.filter((order) => order.orderStatus === 'PACKED' && order.paymentStatus === 'CAPTURED' && !shipments.some((shipment) => shipment.orderId === order.id));
  return <section className="admin-content">
    <div className="admin-title-row"><div><p className="eyebrow">WAREHOUSE FULFILMENT</p><h2>Manual shipment desk</h2><p>Create shipment records and record verified warehouse handoff/status events. No courier API is connected.</p></div><button className="admin-secondary-button" type="button" onClick={() => void load()} disabled={busy}>Refresh</button></div>
    {error && <p className="admin-error" role="alert">{error}</p>}{notice && <p className="admin-hint" role="status">{notice}</p>}
    <div className="admin-grid">
      <form className="admin-panel" onSubmit={createShipment}>
        <h3>Create shipment</h3>
        <label>Packed and paid order<select required value={orderId} onChange={(event) => setOrderId(event.target.value)}><option value="">Choose order</option>{shippableOrders.map((order) => <option key={order.id} value={order.id}>{order.orderNumber} · {order.fulfilmentStatus}</option>)}</select></label>
        <label>Manual carrier code<input required minLength={2} maxLength={40} pattern="[A-Za-z0-9_-]+" value={courierCode} onChange={(event) => setCourierCode(event.target.value)} /></label>
        <label>Tracking reference (optional)<input maxLength={120} value={trackingNumber} onChange={(event) => setTrackingNumber(event.target.value)} /></label>
        <p className="admin-hint">Only packed orders with captured payment can be shipped. This creates an internal record; it does not book a carrier or call a courier service.</p>
        <button className="admin-primary-button" type="submit" disabled={busy || !orderId || !courierCode.trim()}>Create shipment record</button>
      </form>
      <section className="admin-panel"><h3>Shipment status events</h3>
        {shipments.length === 0 ? <p>No shipment records are available.</p> : shipments.map((shipment) => <article key={shipment.id} className="admin-panel">
          <strong>{shipment.shipmentNumber} · {shipment.orderNumber}</strong><p>{shipment.courierCode} · {shipment.trackingNumber ?? 'No tracking reference'} · {shipment.status}</p><small>Created {date(shipment.createdAt)}</small>
          {(transitions[shipment.status] ?? []).length > 0 && <div>
            <label>Next verified status<select value={nextStatus[shipment.id] ?? ''} onChange={(event) => setNextStatus({ ...nextStatus, [shipment.id]: event.target.value })}><option value="">Choose event</option>{(transitions[shipment.status] ?? []).map((value) => <option key={value}>{value}</option>)}</select></label>
            <label>Location (optional)<input maxLength={160} value={location} onChange={(event) => setLocation(event.target.value)} /></label>
            <label>Event note (optional)<input maxLength={500} value={description} onChange={(event) => setDescription(event.target.value)} /></label>
            <button className="admin-secondary-button" type="button" disabled={busy || !nextStatus[shipment.id]} onClick={() => void updateShipment(shipment)}>Record shipment event</button>
          </div>}
        </article>)}
      </section>
    </div>
    <p className="admin-hint">Only record events verified by warehouse staff. Do not mark delivered without delivery evidence. No courier integration or automated tracking is enabled.</p>
  </section>;
}
