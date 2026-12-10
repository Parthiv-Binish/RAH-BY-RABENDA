'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { OperationsActionsClient } from './operations-actions-client';
import { OperationsWorkflowQueuesClient } from './operations-workflow-queues-client';
import { OperationsCustomerCareClient } from './operations-customer-care-client';
import { OperationsShipmentClient } from './operations-shipment-client';
import { OperationsRefundClient } from './operations-refund-client';

type Envelope<T> = { data?: T; error?: { code?: string; message?: string } };
type Order = { id: string; orderNumber: string; orderStatus: string; paymentStatus: string; fulfilmentStatus: string; grandTotalMinor: string; currency: string; createdAt: string; itemCount: number };
type Ticket = { id: string; ticketNumber: string; subject: string; category: string; priority: string; status: string; receivedAt: string; acknowledgementOverdue: boolean; resolutionOverdue: boolean };
type Shipment = { id: string; shipmentNumber: string; orderNumber: string; courierCode: string; trackingNumber?: string | null; status: string; createdAt: string };
type ReturnRequest = { returnRequestId: string; returnNumber: string; orderNumber: string; reason: string; status: string; requestedAt: string; itemCount: number };
type Cancellation = { requestId: string; orderNumber: string; orderStatus: string; paymentStatus: string; grandTotalMinor: string; reason: string; status: string; requestedAt: string };
type Warehouse = { id: string; code: string; name: string };
type StockBalance = { id: string; variantId: string; productCode: string; productName: string; sku: string; warehouseId: string; warehouseCode: string; warehouseName: string; onHandQty: number; reservedQty: number; blockedQty: number; availableQty: number; reorderPointQty: number | null; reorderQuantity: number | null; lowStock: boolean; updatedAt: string };

function date(value: string) {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? '—' : parsed.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}
function money(minor: string, currency: string) {
  const amount = Number(minor);
  return Number.isFinite(amount) ? new Intl.NumberFormat('en-IN', { style: 'currency', currency, maximumFractionDigits: 2 }).format(amount / 100) : '—';
}

export function OperationsAdminClient() {
  const router = useRouter();
  const [orders, setOrders] = useState<Order[]>([]);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [returns, setReturns] = useState<ReturnRequest[]>([]);
  const [cancellations, setCancellations] = useState<Cancellation[]>([]);
  const [stockBalances, setStockBalances] = useState<StockBalance[]>([]);
  const [replenishmentDrafts, setReplenishmentDrafts] = useState<Record<string, { reorderPointQty: string; reorderQuantity: string }>>({});
  const [replenishmentBusy, setReplenishmentBusy] = useState<string | null>(null);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [selectedWarehouseId, setSelectedWarehouseId] = useState('');
  const [unavailable, setUnavailable] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const sessionResponse = await fetch('/api/auth/session', { cache: 'no-store' });
      const session = await sessionResponse.json() as { authenticated: boolean };
      if (!session.authenticated) {
        router.replace('/admin/login');
        return;
      }
      const warehouseResponse = await fetch('/api/admin/operations/inventory/warehouses', { cache: 'no-store' });
      const warehousePayload = await warehouseResponse.json() as Envelope<Warehouse[]>;
      const accessibleWarehouses = warehouseResponse.ok ? warehousePayload.data ?? [] : [];
      setWarehouses(accessibleWarehouses);
      const selectedWarehouse = accessibleWarehouses.find((item) => item.id === selectedWarehouseId) ?? accessibleWarehouses[0];
      if (selectedWarehouse && selectedWarehouse.id !== selectedWarehouseId) setSelectedWarehouseId(selectedWarehouse.id);
      const endpoints: Array<[string, string]> = [
        ['Orders', '/api/admin/operations/orders'],
        ['Support', '/api/admin/operations/support/tickets'],
        ['Shipments', '/api/admin/operations/shipments'],
        ['Returns', '/api/admin/operations/returns'],
        ['Cancellations', '/api/admin/operations/orders/cancellations'],
      ];
      if (selectedWarehouse) endpoints.push(['Inventory', `/api/admin/operations/inventory/balances?warehouseId=${encodeURIComponent(selectedWarehouse.id)}&limit=200`]);
      const responses = await Promise.all(endpoints.map(async ([label, url]) => {
        try {
          const response = await fetch(url, { cache: 'no-store' });
          const payload = await response.json() as Envelope<unknown[]>;
          return { label, ok: response.ok, status: response.status, data: payload.data ?? [] };
        } catch {
          return { label, ok: false, status: 503, data: [] as unknown[] };
        }
      }));
      const missing = responses.filter((item) => !item.ok).map((item) => item.label);
      if (!warehouseResponse.ok && !missing.includes('Inventory')) missing.push('Inventory');
      setUnavailable(missing);
      const byLabel = new Map(responses.map((item) => [item.label, item.data]));
      setOrders((byLabel.get('Orders') ?? []) as Order[]);
      setTickets((byLabel.get('Support') ?? []) as Ticket[]);
      setShipments((byLabel.get('Shipments') ?? []) as Shipment[]);
      setReturns((byLabel.get('Returns') ?? []) as ReturnRequest[]);
      setCancellations((byLabel.get('Cancellations') ?? []) as Cancellation[]);
      const nextBalances = (byLabel.get('Inventory') ?? []) as StockBalance[];
      setStockBalances(nextBalances);
      setReplenishmentDrafts(Object.fromEntries(nextBalances.map((item) => [item.id, {
        reorderPointQty: item.reorderPointQty == null ? '' : String(item.reorderPointQty),
        reorderQuantity: item.reorderQuantity == null ? '' : String(item.reorderQuantity),
      }])));
    } catch {
      setError('Could not load the operations workspace.');
    } finally {
      setLoading(false);
    }
  }, [router, selectedWarehouseId]);

  async function saveReplenishmentPolicy(item: StockBalance) {
    const draft = replenishmentDrafts[item.id];
    if (!draft) return;
    if ((draft.reorderPointQty === '') !== (draft.reorderQuantity === '')) {
      setError('Enter both the reorder point and suggested quantity, or clear both to disable the alert.');
      return;
    }
    const reorderPointQty = draft.reorderPointQty === '' ? null : Number(draft.reorderPointQty);
    const reorderQuantity = draft.reorderQuantity === '' ? null : Number(draft.reorderQuantity);
    if ((reorderPointQty !== null && (!Number.isSafeInteger(reorderPointQty) || reorderPointQty < 0))
      || (reorderQuantity !== null && (!Number.isSafeInteger(reorderQuantity) || reorderQuantity < 1))) {
      setError('Replenishment values must be whole, non-negative quantities; suggested quantity must be at least one.');
      return;
    }
    setReplenishmentBusy(item.id); setError('');
    try {
      const response = await fetch('/api/admin/operations/inventory/replenishment-policy', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ warehouseId: item.warehouseId, variantId: item.variantId, reorderPointQty, reorderQuantity }),
      });
      const payload = await response.json() as Envelope<unknown>;
      if (!response.ok) throw new Error(payload.error?.message ?? 'Replenishment policy could not be saved.');
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Replenishment policy could not be saved.');
    } finally { setReplenishmentBusy(null); }
  }

  useEffect(() => { void load(); }, [load]);

  return <div className="admin-content">
    <div className="admin-title-row">
      <div><p className="eyebrow">FULFILMENT & CUSTOMER CARE</p><h1>Operations workspace</h1><p>Read-only queues for orders, support, shipments, returns and cancellations. All data is permission-checked by the API.</p></div>
      <div className="admin-form-row"><Link className="admin-secondary-button" href="/admin/pos">POS sessions</Link><button className="admin-secondary-button" type="button" onClick={() => void load()} disabled={loading}>Refresh</button></div>
    </div>
    {error && <p className="admin-error" role="alert">{error}</p>}
    {unavailable.length > 0 && <p className="admin-hint">Some queues are unavailable to this account or the service is not configured: {unavailable.join(', ')}. Access is not inferred from this screen.</p>}
    {loading ? <p>Loading operational queues…</p> : (
      <div className="admin-grid">
        <section className="admin-panel admin-product-list">
          <div className="admin-list-heading"><div><p className="eyebrow">ORDER MANAGEMENT</p><h2>Recent orders</h2></div><span>{orders.length}</span></div>
          {orders.length === 0 ? <p>No orders are available.</p> : <div className="admin-table-wrap"><table><thead><tr><th>Order</th><th>Value</th><th>Payment / fulfilment</th></tr></thead><tbody>
            {orders.map((order) => <tr key={order.id}><td><strong>{order.orderNumber}</strong><small>{date(order.createdAt)} · {order.itemCount} items</small></td><td>{money(order.grandTotalMinor, order.currency)}</td><td><span className="admin-status">{order.orderStatus}</span><small>{order.paymentStatus} / {order.fulfilmentStatus}</small></td></tr>)}
          </tbody></table></div>}
        </section>
        <section className="admin-panel admin-product-list">
          <div className="admin-list-heading"><div><p className="eyebrow">CUSTOMER CARE</p><h2>Support tickets</h2></div><span>{tickets.length}</span></div>
          {tickets.length === 0 ? <p>No support tickets are available.</p> : <div className="admin-table-wrap"><table><thead><tr><th>Ticket</th><th>Priority</th><th>SLA</th></tr></thead><tbody>
            {tickets.map((ticket) => <tr key={ticket.id}><td><strong>{ticket.ticketNumber}</strong><small>{ticket.subject}</small></td><td>{ticket.priority} / {ticket.status}</td><td>{ticket.acknowledgementOverdue || ticket.resolutionOverdue ? <span className="admin-status admin-status-error">Overdue</span> : 'Within target'}</td></tr>)}
          </tbody></table></div>}
        </section>
        <section className="admin-panel admin-product-list">
          <div className="admin-list-heading"><div><p className="eyebrow">DELIVERY</p><h2>Shipments</h2></div><span>{shipments.length}</span></div>
          {shipments.length === 0 ? <p>No shipments are available.</p> : <div className="admin-table-wrap"><table><thead><tr><th>Shipment</th><th>Courier / tracking</th><th>Status</th></tr></thead><tbody>
            {shipments.map((shipment) => <tr key={shipment.id}><td><strong>{shipment.shipmentNumber}</strong><small>Order {shipment.orderNumber}</small></td><td>{shipment.courierCode}<small>{shipment.trackingNumber ?? 'Tracking pending'}</small></td><td><span className="admin-status">{shipment.status}</span></td></tr>)}
          </tbody></table></div>}
        </section>
        <section className="admin-panel admin-product-list">
          <div className="admin-list-heading"><div><p className="eyebrow">AFTER-SALES</p><h2>Return requests</h2></div><span>{returns.length}</span></div>
          {returns.length === 0 ? <p>No open return requests are available.</p> : <div className="admin-table-wrap"><table><thead><tr><th>Return</th><th>Reason</th><th>Status</th></tr></thead><tbody>
            {returns.map((item) => <tr key={item.returnRequestId}><td><strong>{item.returnNumber}</strong><small>Order {item.orderNumber} · {item.itemCount} items</small></td><td>{item.reason}</td><td><span className="admin-status">{item.status}</span></td></tr>)}
          </tbody></table></div>}
        </section>
        <section className="admin-panel admin-product-list">
          <div className="admin-list-heading"><div><p className="eyebrow">ORDER EXCEPTIONS</p><h2>Cancellations</h2></div><span>{cancellations.length}</span></div>
          {cancellations.length === 0 ? <p>No open cancellation requests are available.</p> : <div className="admin-table-wrap"><table><thead><tr><th>Order</th><th>Reason</th><th>Payment / status</th></tr></thead><tbody>
            {cancellations.map((item) => <tr key={item.requestId}><td><strong>{item.orderNumber}</strong><small>{date(item.requestedAt)}</small></td><td>{item.reason}</td><td>{item.paymentStatus}<small>{item.orderStatus} / {item.status}</small></td></tr>)}
          </tbody></table></div>}
        </section>
        <section className="admin-panel admin-product-list">
          <div className="admin-list-heading"><div><p className="eyebrow">WAREHOUSE CONTROL</p><h2>Stock balances</h2></div><span>{stockBalances.length}</span></div>
          {warehouses.length > 0 && <label>Warehouse scope<select value={selectedWarehouseId} onChange={(event) => setSelectedWarehouseId(event.target.value)}>{warehouses.map((warehouse) => <option key={warehouse.id} value={warehouse.id}>{warehouse.name} ({warehouse.code})</option>)}</select></label>}
          {stockBalances.length === 0 ? <p>{warehouses.length === 0 ? 'No inventory warehouse access is assigned to this staff account.' : 'No inventory balances are recorded for this warehouse.'}</p> : <div className="admin-table-wrap"><table><thead><tr><th>Product / SKU</th><th>Warehouse</th><th>On hand / reserved</th><th>Available</th><th>Reorder point</th><th>Suggested qty</th><th>Policy</th></tr></thead><tbody>
            {stockBalances.map((item) => <tr key={item.id}>
              <td><strong>{item.productName}</strong><small>{item.productCode} · {item.sku}</small></td>
              <td>{item.warehouseName}<small>{item.warehouseCode}</small></td>
              <td>{item.onHandQty} / {item.reservedQty}<small>{item.blockedQty} blocked</small></td>
              <td>{item.lowStock ? <span className="admin-status admin-status-error">{item.availableQty} · Reorder</span> : item.availableQty}</td>
              <td><label className="admin-inline-field"><span className="sr-only">Reorder point for {item.sku}</span><input aria-label={'Reorder point for ' + item.sku} type="number" min="0" max="1000000" step="1" value={replenishmentDrafts[item.id]?.reorderPointQty ?? ''} onChange={(event) => setReplenishmentDrafts((state) => ({ ...state, [item.id]: { ...(state[item.id] ?? { reorderPointQty: '', reorderQuantity: '' }), reorderPointQty: event.target.value } }))} /></label></td>
              <td><label className="admin-inline-field"><span className="sr-only">Suggested replenishment quantity for {item.sku}</span><input aria-label={'Suggested replenishment quantity for ' + item.sku} type="number" min="1" max="1000000" step="1" value={replenishmentDrafts[item.id]?.reorderQuantity ?? ''} onChange={(event) => setReplenishmentDrafts((state) => ({ ...state, [item.id]: { ...(state[item.id] ?? { reorderPointQty: '', reorderQuantity: '' }), reorderQuantity: event.target.value } }))} /></label></td>
              <td><button className="admin-secondary-button" type="button" disabled={replenishmentBusy !== null} onClick={() => void saveReplenishmentPolicy(item)}>{replenishmentBusy === item.id ? 'Saving…' : 'Save policy'}</button></td>
            </tr>)}
          </tbody></table></div>}
          <p className="admin-hint">Reorder points and suggested quantities are blank until configured by an authorised warehouse manager. No default stock threshold is assumed.</p>
        </section>
      </div>
    )}
    <OperationsCustomerCareClient />
    <OperationsShipmentClient />
    <OperationsRefundClient />
    {warehouses.length > 0 && selectedWarehouseId && <><OperationsActionsClient warehouses={warehouses} balances={stockBalances} selectedWarehouseId={selectedWarehouseId} onChanged={() => void load()} /><OperationsWorkflowQueuesClient warehouseId={selectedWarehouseId} onChanged={() => void load()} /></>}
    <p className="admin-hint">Order, payment, return and support transitions remain governed by their dedicated permission-checked APIs. No courier provider is connected.</p>
    <p><Link href="/admin/catalogue" className="admin-back-link">Back to catalogue workspace</Link></p>
  </div>;
}
