'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';

type Item = { variantId: string; quantity?: number; receivedQuantity?: number; systemQuantity?: number; countedQuantity?: number; acceptedQuantity?: number; rejectedQuantity?: number; reasonCode?: string | null };
type Transfer = { id: string; transferNumber: string; status: string; sourceWarehouseId: string; destinationWarehouseId: string; sourceWarehouseName: string; destinationWarehouseName: string; items: Item[] };
type Count = { id: string; countNumber: string; status: string; submittedBy: string | null; itemCount: number; items: Item[] };
type PurchaseOrder = { id: string; poNumber: string; status: string; supplierName: string; warehouseName: string; totalMinor: string };
type Receipt = { id: string; receiptNumber: string; purchaseOrderNumber: string; status: string; warehouseName: string; items: Item[] };

export function OperationsWorkflowQueuesClient({ warehouseId, onChanged }: { warehouseId: string; onChanged: () => void }) {
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [counts, setCounts] = useState<Count[]>([]);
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [qcReceipt, setQcReceipt] = useState('');
  const [qcNotes, setQcNotes] = useState('');
  const [qcJson, setQcJson] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    if (!warehouseId) return;
    const paths = [
      `/api/admin/operations/transfers?warehouseId=${encodeURIComponent(warehouseId)}`,
      `/api/admin/operations/cycle-counts?warehouseId=${encodeURIComponent(warehouseId)}`,
      '/api/admin/operations/purchase-orders',
      '/api/admin/operations/goods-receipts',
    ];
    const responses = await Promise.all(paths.map(async (path) => {
      try {
        const response = await fetch(path, { cache: 'no-store' });
        const payload = await response.json() as { data?: unknown[] };
        return { ok: response.ok, data: response.ok ? payload.data ?? [] : [] };
      } catch {
        return { ok: false, data: [] as unknown[] };
      }
    }));
    const [transferQueue = { ok: false, data: [] as unknown[] },
      countQueue = { ok: false, data: [] as unknown[] },
      orderQueue = { ok: false, data: [] as unknown[] },
      receiptQueue = { ok: false, data: [] as unknown[] }] = responses;
    setTransfers(transferQueue.data as Transfer[]);
    setCounts(countQueue.data as Count[]);
    setOrders(orderQueue.data as PurchaseOrder[]);
    setReceipts(receiptQueue.data as Receipt[]);
    setError([transferQueue, countQueue, orderQueue, receiptQueue].some((item) => !item.ok)
      ? 'Some workflow queues are unavailable to this staff role; accessible queues remain active.' : '');
  }, [warehouseId]);

  useEffect(() => { void load().catch((e) => setError(e instanceof Error ? e.message : 'Could not load workflow queues.')); }, [load]);

  async function send(path: string, body: unknown) {
    const response = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store' });
    const payload = await response.json() as { data?: Record<string, unknown>; error?: { message?: string } };
    if (!response.ok) throw new Error(payload.error?.message ?? 'The workflow action failed.');
    return payload.data ?? {};
  }

  async function act(key: string, fn: () => Promise<void>) {
    setBusy(key); setError(''); setMessage('');
    try { await fn(); await load(); onChanged(); setMessage('Workflow action completed.'); }
    catch (e) { setError(e instanceof Error ? e.message : 'The workflow action failed.'); }
    finally { setBusy(''); }
  }

  function beginQc(receipt: Receipt) {
    setQcReceipt(receipt.id);
    setQcNotes('');
    setQcJson(JSON.stringify(receipt.items.map((item) => ({ variantId: item.variantId, acceptedQuantity: item.receivedQuantity ?? 0, rejectedQuantity: 0 })), null, 2));
  }

  async function submitQc(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    let items: unknown;
    try { items = JSON.parse(qcJson); } catch { setError('QC quantities must be valid JSON.'); return; }
    await act('qc', async () => {
      await send(`/api/admin/operations/goods-receipts/${qcReceipt}/quality-check`, { notes: qcNotes, items });
      setQcReceipt(''); setQcJson(''); setQcNotes('');
    });
  }

  return <section className="admin-panel" aria-labelledby="operations-queues-title">
    <div className="admin-list-heading"><div><p className="eyebrow">APPROVALS & EXCEPTIONS</p><h2 id="operations-queues-title">Operational workflow queues</h2></div><button className="admin-secondary-button" type="button" onClick={() => void load().catch((e) => setError(e instanceof Error ? e.message : 'Refresh failed.'))}>Refresh queues</button></div>
    {message && <p className="admin-hint" role="status">{message}</p>}
    {error && <p className="admin-error" role="alert">{error}</p>}
    <div className="admin-grid">
      <section className="admin-panel"><h3>Warehouse transfers</h3>{transfers.length === 0 ? <p>No transfers found.</p> : transfers.map((item) => <div key={item.id} className="admin-list-row"><strong>{item.transferNumber}</strong><small>{item.sourceWarehouseName} → {item.destinationWarehouseName} · {item.status}</small>{item.status === 'DRAFT' && item.sourceWarehouseId === warehouseId && <button className="admin-secondary-button" disabled={busy !== ''} onClick={() => void act(item.id, async () => { await send(`/api/admin/operations/transfers/${item.id}/dispatch`, { sourceWarehouseId: warehouseId }); })}>Dispatch</button>}{item.status === 'IN_TRANSIT' && item.destinationWarehouseId === warehouseId && <button className="admin-secondary-button" disabled={busy !== ''} onClick={() => void act(item.id, async () => { await send(`/api/admin/operations/transfers/${item.id}/receive`, { destinationWarehouseId: warehouseId, reason: 'Destination warehouse receipt confirmed', items: item.items.map((line) => ({ variantId: line.variantId, receivedQuantity: line.quantity })) }); })}>Confirm full receipt</button>}</div>)}</section>
      <section className="admin-panel"><h3>Cycle count approvals</h3>{counts.filter((item) => item.status === 'SUBMITTED').length === 0 ? <p>No submitted counts await approval.</p> : counts.filter((item) => item.status === 'SUBMITTED').map((item) => <div key={item.id} className="admin-list-row"><strong>{item.countNumber}</strong><small>{item.itemCount} SKUs · submitted for independent approval</small><button className="admin-secondary-button" disabled={busy !== ''} onClick={() => void act(item.id, async () => { await send(`/api/admin/operations/cycle-counts/${item.id}/approve`, { warehouseId }); })}>Approve count variance</button></div>)}</section>
      <section className="admin-panel"><h3>Purchase order approvals</h3>{orders.filter((item) => item.status === 'PENDING_APPROVAL').length === 0 ? <p>No purchase orders await approval.</p> : orders.filter((item) => item.status === 'PENDING_APPROVAL').map((item) => <div key={item.id} className="admin-list-row"><strong>{item.poNumber}</strong><small>{item.supplierName} · {item.warehouseName} · {item.status}</small><button className="admin-secondary-button" disabled={busy !== ''} onClick={() => void act(item.id, async () => { await send(`/api/admin/operations/purchase-orders/${item.id}/approve`, {}); })}>Approve purchase order</button></div>)}</section>
      <section className="admin-panel"><h3>Goods receipt quality checks</h3>{receipts.filter((item) => item.status === 'QC_PENDING').length === 0 ? <p>No receipts await inspection.</p> : receipts.filter((item) => item.status === 'QC_PENDING').map((item) => <div key={item.id} className="admin-list-row"><strong>{item.receiptNumber}</strong><small>{item.purchaseOrderNumber} · {item.warehouseName}</small><button className="admin-secondary-button" disabled={busy !== ''} onClick={() => beginQc(item)}>Inspect receipt</button></div>)}</section>
    </div>
    {qcReceipt && <form className="admin-panel" onSubmit={submitQc}>
      <h3>Receipt quality inspection</h3>
      <label>Inspection notes<input value={qcNotes} onChange={(event) => setQcNotes(event.target.value)} minLength={3} maxLength={1000} required /></label>
      <label>Per-SKU accepted/rejected quantities (JSON)<textarea value={qcJson} onChange={(event) => setQcJson(event.target.value)} rows={8} required /></label>
      <p className="admin-hint">Accepted plus rejected quantities must equal received quantity for every SKU. Rejected lines must include a rejectionReason.</p>
      <button className="admin-primary-button" disabled={busy !== ''} type="submit">{busy === 'qc' ? 'Saving inspection…' : 'Submit quality inspection'}</button>
      <button className="admin-secondary-button" type="button" onClick={() => setQcReceipt('')}>Cancel</button>
    </form>}
  </section>;
}
