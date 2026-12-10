'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';

type Envelope<T> = { data?: T; error?: { message?: string } };
type Supplier = { id: string; supplierCode: string; legalName: string };
type Warehouse = { id: string; code: string; name: string };
type Variant = { variantId: string; sku: string; variantName: string | null; productName: string };
type PurchaseOrder = { id: string; poNumber: string; status: string; totalMinor: string; currency: string; supplierName: string; warehouseName: string; createdAt: string };
type POLine = { variantId: string; sku: string; productName: string; orderedQuantity: number; receivedQuantity: number; outstandingQuantity: number; unitCostMinor: string; taxMinor: string };
type PODetail = { id: string; poNumber: string; status: string; supplierName: string; warehouseName: string; items: POLine[] };
type Receipt = { id: string; receiptNumber: string; status: string; purchaseOrderNumber: string; warehouseName: string; items: Array<{ variantId: string; receivedQuantity: number; acceptedQuantity: number; rejectedQuantity: number }> };
type DraftLine = { variantId: string; quantity: string; unitCostMinor: string; taxMinor: string };
const money = (value: string | number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(Number(value) / 100);

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body) headers.set('Content-Type', 'application/json');
  const response = await fetch('/api/admin/operations/' + path, { ...init, headers, cache: 'no-store' });
  const payload = await response.json().catch(() => ({})) as Envelope<T>;
  if (!response.ok) throw new Error(payload.error?.message ?? `Request failed (${response.status})`);
  return payload.data as T;
}

export function ProcurementAdminClient() {
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [variants, setVariants] = useState<Variant[]>([]);
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [supplierId, setSupplierId] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [expectedAt, setExpectedAt] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([{ variantId: '', quantity: '1', unitCostMinor: '0', taxMinor: '0' }]);
  const [selected, setSelected] = useState<PODetail | null>(null);
  const [receiptQuantities, setReceiptQuantities] = useState<Record<string, string>>({});
  const [qcReceipt, setQcReceipt] = useState<Receipt | null>(null);
  const [qcNotes, setQcNotes] = useState('');
  const [qcDecisions, setQcDecisions] = useState<Record<string, { accepted: string; rejected: string; reason: string }>>({});
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const purchaseOrderKey = useRef<string | null>(null);
  const goodsReceiptKey = useRef<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    const results = await Promise.allSettled([
      api<PurchaseOrder[]>('purchase-orders'),
      api<Supplier[]>('suppliers'),
      api<Variant[]>('purchase-order-variants'),
      api<Warehouse[]>('inventory/warehouses'),
      api<Receipt[]>('goods-receipts'),
    ]);
    const [poResult, supplierResult, variantResult, warehouseResult, receiptResult] = results;
    if (poResult.status === 'fulfilled') setOrders(poResult.value); else setError(poResult.reason instanceof Error ? poResult.reason.message : 'Purchase orders unavailable');
    if (supplierResult.status === 'fulfilled') setSuppliers(supplierResult.value);
    if (variantResult.status === 'fulfilled') setVariants(variantResult.value);
    if (warehouseResult.status === 'fulfilled') setWarehouses(warehouseResult.value);
    if (receiptResult.status === 'fulfilled') setReceipts(receiptResult.value);
    if (supplierResult.status === 'fulfilled' && supplierResult.value[0]) setSupplierId((current) => current || supplierResult.value[0]!.id);
    if (warehouseResult.status === 'fulfilled' && warehouseResult.value[0]) setWarehouseId((current) => current || warehouseResult.value[0]!.id);
    setLoading(false);
  }, []);
  useEffect(() => { void load(); }, [load]);

  function updateLine(index: number, patch: Partial<DraftLine>) {
    setLines((current) => current.map((line, i) => i === index ? { ...line, ...patch } : line));
  }

  async function createPurchaseOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      if (!supplierId || !warehouseId) throw new Error('Choose an active supplier and warehouse.');
      const items = lines.map((line) => ({
        variantId: line.variantId, quantity: Number(line.quantity),
        unitCostMinor: Number(line.unitCostMinor), taxMinor: Number(line.taxMinor),
      }));
      if (items.some((line) => !line.variantId || !Number.isSafeInteger(line.quantity) || line.quantity < 1 || !Number.isSafeInteger(line.unitCostMinor) || line.unitCostMinor < 0 || !Number.isSafeInteger(line.taxMinor) || line.taxMinor < 0)) {
        throw new Error('Complete each SKU, quantity, unit cost and tax using whole minor-unit amounts.');
      }
      purchaseOrderKey.current ??= `po-${crypto.randomUUID()}`;
      const result = await api<{ poNumber: string; status: string }>('purchase-orders', {
        method: 'POST',
        body: JSON.stringify({ idempotencyKey: purchaseOrderKey.current, supplierId, warehouseId, ...(expectedAt ? { expectedAt: new Date(expectedAt).toISOString() } : {}), items }),
      });
      purchaseOrderKey.current = null;
      setNotice(`Purchase order ${result.poNumber} submitted for maker-checker approval.`);
      setLines([{ variantId: '', quantity: '1', unitCostMinor: '0', taxMinor: '0' }]); setExpectedAt('');
      await load();
    } catch (cause) { setError((cause as Error).message); }
    finally { setBusy(false); }
  }

  async function openOrder(id: string) {
    setError('');
    try {
      const detail = await api<PODetail>(`purchase-orders/${id}`);
      setSelected(detail);
      setReceiptQuantities(Object.fromEntries(detail.items.map((item) => [item.variantId, String(item.outstandingQuantity)])));
    } catch (cause) { setError((cause as Error).message); }
  }

  async function approve(id: string) {
    setBusy(true); setError(''); setNotice('');
    try {
      await api(`purchase-orders/${id}/approve`, { method: 'POST', body: JSON.stringify({}) });
      setNotice('Purchase order approved. A different staff member must have created it.');
      await load();
      if (selected?.id === id) await openOrder(id);
    } catch (cause) { setError((cause as Error).message); }
    finally { setBusy(false); }
  }

  async function recordReceipt() {
    if (!selected) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const items = selected.items.map((item) => ({ variantId: item.variantId, receivedQuantity: Number(receiptQuantities[item.variantId] ?? 0) }));
      if (!items.some((item) => item.receivedQuantity > 0) || items.some((item) => !Number.isInteger(item.receivedQuantity) || item.receivedQuantity < 0 || item.receivedQuantity > (selected.items.find((line) => line.variantId === item.variantId)?.outstandingQuantity ?? 0))) {
        throw new Error('Enter at least one positive receipt quantity without exceeding outstanding quantities.');
      }
      goodsReceiptKey.current ??= `gr-${crypto.randomUUID()}`;
      const result = await api<{ receiptNumber: string }>(`purchase-orders/${selected.id}/receipts`, {
        method: 'POST', body: JSON.stringify({ idempotencyKey: goodsReceiptKey.current, items }),
      });
      goodsReceiptKey.current = null;
      setNotice(`Goods receipt ${result.receiptNumber} recorded. It is pending independent quality inspection.`);
      await load(); await openOrder(selected.id);
    } catch (cause) { setError((cause as Error).message); }
    finally { setBusy(false); }
  }

  async function inspectReceipt() {
    if (!qcReceipt) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const decisions = qcReceipt.items.map((item) => {
        const decision = qcDecisions[item.variantId] ?? { accepted: String(item.receivedQuantity), rejected: '0', reason: '' };
        const acceptedQuantity = Number(decision.accepted);
        const rejectedQuantity = Number(decision.rejected);
        if (!Number.isInteger(acceptedQuantity) || !Number.isInteger(rejectedQuantity) || acceptedQuantity < 0 || rejectedQuantity < 0 || acceptedQuantity + rejectedQuantity !== item.receivedQuantity) {
          throw new Error(`Accepted and rejected quantities must total ${item.receivedQuantity} for ${item.variantId}.`);
        }
        if (rejectedQuantity > 0 && decision.reason.trim().length < 3) throw new Error(`Add a rejection reason for ${item.variantId}.`);
        return { variantId: item.variantId, acceptedQuantity, rejectedQuantity, ...(rejectedQuantity > 0 ? { rejectionReason: decision.reason.trim() } : {}) };
      });
      const result = await api<{ status: string }>(`goods-receipts/${qcReceipt.id}/quality-check`, {
        method: 'POST', body: JSON.stringify({ notes: qcNotes.trim(), items: decisions }),
      });
      setNotice(`Quality inspection completed: ${result.status}. Accepted goods are now recorded in the stock ledger.`);
      setQcReceipt(null); setQcNotes(''); setQcDecisions({}); await load();
    } catch (cause) { setError((cause as Error).message); }
    finally { setBusy(false); }
  }

  return <section className="admin-content">
    <div className="admin-title-row"><div><p className="eyebrow">SUPPLY CHAIN / PROCUREMENT</p><h1>Procurement</h1><p>Supplier purchase orders, independent approvals, goods receipts and quality inspection.</p></div><button className="admin-secondary-button" type="button" onClick={() => void load()} disabled={loading}>Refresh</button></div>
    {error && <p className="checkout-error" role="alert">{error}</p>}
    {notice && <p className="checkout-notice" role="status">{notice}</p>}
    <section className="admin-panel"><div className="admin-list-heading"><div><p className="eyebrow">PURCHASE ORDERS</p><h2>Recent orders</h2></div><span>{orders.length} shown</span></div>
      {loading ? <p role="status">Loading procurement data…</p> : orders.length === 0 ? <p>No purchase orders are available to this account.</p> : <div className="admin-table-wrap"><table><thead><tr><th>PO number</th><th>Supplier</th><th>Warehouse</th><th>Status</th><th>Total</th><th>Actions</th></tr></thead><tbody>{orders.map((order) => <tr key={order.id}><td>{order.poNumber}</td><td>{order.supplierName}</td><td>{order.warehouseName}</td><td>{order.status}</td><td>{money(order.totalMinor)}</td><td><button className="text-button" type="button" onClick={() => void openOrder(order.id)}>Details</button>{order.status === 'PENDING_APPROVAL' && <button className="text-button" type="button" disabled={busy} onClick={() => void approve(order.id)}>Approve</button>}</td></tr>)}</tbody></table></div>}
    </section>
    <section className="admin-panel"><p className="eyebrow">CREATE / MAKER</p><h2>New purchase order</h2>
      <form onSubmit={createPurchaseOrder} className="admin-form-grid">
        <label>Supplier<select required value={supplierId} onChange={(event) => setSupplierId(event.target.value)}><option value="">Select supplier</option>{suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.supplierCode} · {supplier.legalName}</option>)}</select></label>
        <label>Receiving warehouse<select required value={warehouseId} onChange={(event) => setWarehouseId(event.target.value)}><option value="">Select warehouse</option>{warehouses.map((warehouse) => <option key={warehouse.id} value={warehouse.id}>{warehouse.code} · {warehouse.name}</option>)}</select></label>
        <label>Expected delivery (optional)<input type="datetime-local" value={expectedAt} onChange={(event) => setExpectedAt(event.target.value)} /></label>
        {lines.map((line, index) => <div className="admin-form-wide admin-panel" key={index}><div className="admin-form-grid">
          <label>Product variant<select required value={line.variantId} onChange={(event) => updateLine(index, { variantId: event.target.value })}><option value="">Select SKU</option>{variants.map((variant) => <option key={variant.variantId} value={variant.variantId}>{variant.productName} · {variant.variantName ?? variant.sku}</option>)}</select></label>
          <label>Quantity<input type="number" required min={1} max={100000} step={1} value={line.quantity} onChange={(event) => updateLine(index, { quantity: event.target.value })} /></label>
          <label>Unit cost (paise)<input type="number" required min={0} max={1000000000} step={1} value={line.unitCostMinor} onChange={(event) => updateLine(index, { unitCostMinor: event.target.value })} /></label>
          <label>Tax amount for line (paise)<input type="number" required min={0} max={1000000000} step={1} value={line.taxMinor} onChange={(event) => updateLine(index, { taxMinor: event.target.value })} /></label>
          {lines.length > 1 && <button className="text-button" type="button" onClick={() => setLines((current) => current.filter((_, i) => i !== index))}>Remove line</button>}
        </div></div>)}
        <button className="admin-secondary-button" type="button" onClick={() => setLines((current) => [...current, { variantId: '', quantity: '1', unitCostMinor: '0', taxMinor: '0' }])} disabled={lines.length >= 200}>Add SKU line</button>
        <button className="admin-primary-button" type="submit" disabled={busy || !suppliers.length || !warehouses.length || !variants.length}>{busy ? 'SUBMITTING…' : 'SUBMIT FOR APPROVAL'}</button>
      </form>
    </section>
    {selected && <section className="admin-panel"><div className="admin-title-row"><div><p className="eyebrow">PURCHASE ORDER DETAIL</p><h2>{selected.poNumber}</h2><p>{selected.supplierName} · {selected.warehouseName} · {selected.status}</p></div><button className="text-button" type="button" onClick={() => setSelected(null)}>Close</button></div>
      <div className="admin-table-wrap"><table><thead><tr><th>SKU</th><th>Product</th><th>Ordered</th><th>Received</th><th>Outstanding</th><th>Receive now</th></tr></thead><tbody>{selected.items.map((item) => <tr key={item.variantId}><td>{item.sku}</td><td>{item.productName}</td><td>{item.orderedQuantity}</td><td>{item.receivedQuantity}</td><td>{item.outstandingQuantity}</td><td><input aria-label={`Receive quantity for ${item.sku}`} type="number" min={0} max={item.outstandingQuantity} step={1} value={receiptQuantities[item.variantId] ?? '0'} onChange={(event) => setReceiptQuantities((current) => ({ ...current, [item.variantId]: event.target.value }))} disabled={!['APPROVED','SENT','PARTIALLY_RECEIVED'].includes(selected.status) || item.outstandingQuantity === 0} /></td></tr>)}</tbody></table></div>
      <button className="admin-primary-button" type="button" onClick={() => void recordReceipt()} disabled={busy || !['APPROVED','SENT','PARTIALLY_RECEIVED'].includes(selected.status) || !selected.items.some((item) => item.outstandingQuantity > 0)}>RECORD GOODS RECEIPT</button>
    </section>}
    <section className="admin-panel"><p className="eyebrow">GOODS RECEIPTS / QUALITY CONTROL</p><h2>Inspection queue</h2>
      {receipts.length === 0 ? <p>No goods receipts are available to this account.</p> : <div className="admin-table-wrap"><table><thead><tr><th>Receipt</th><th>Purchase order</th><th>Warehouse</th><th>Status</th><th>Action</th></tr></thead><tbody>{receipts.map((receipt) => <tr key={receipt.id}><td>{receipt.receiptNumber}</td><td>{receipt.purchaseOrderNumber}</td><td>{receipt.warehouseName}</td><td>{receipt.status}</td><td>{receipt.status === 'QC_PENDING' && <button className="text-button" type="button" onClick={() => { setQcReceipt(receipt); setQcDecisions(Object.fromEntries(receipt.items.map((item) => [item.variantId, { accepted: String(item.receivedQuantity), rejected: '0', reason: '' }]))); }}>Inspect</button>}</td></tr>)}</tbody></table></div>}
    </section>
    {qcReceipt && <section className="admin-panel"><p className="eyebrow">INDEPENDENT INSPECTION</p><h2>{qcReceipt.receiptNumber}</h2><p>Accept all received quantities only after physical inspection. Rejections must be recorded with a reason; this quick action accepts all items and is disabled if you cannot verify them.</p>
      <div className="admin-table-wrap"><table><thead><tr><th>SKU</th><th>Received</th><th>Accepted</th><th>Rejected</th><th>Rejection reason</th></tr></thead><tbody>{qcReceipt.items.map((item) => {
        const decision = qcDecisions[item.variantId] ?? { accepted: String(item.receivedQuantity), rejected: '0', reason: '' };
        return <tr key={item.variantId}><td>{variants.find((variant) => variant.variantId === item.variantId)?.sku ?? item.variantId}</td><td>{item.receivedQuantity}</td>
          <td><input aria-label={`Accepted quantity for ${item.variantId}`} type="number" min={0} max={item.receivedQuantity} value={decision.accepted} onChange={(event) => setQcDecisions((current) => ({ ...current, [item.variantId]: { ...decision, accepted: event.target.value } }))} /></td>
          <td><input aria-label={`Rejected quantity for ${item.variantId}`} type="number" min={0} max={item.receivedQuantity} value={decision.rejected} onChange={(event) => setQcDecisions((current) => ({ ...current, [item.variantId]: { ...decision, rejected: event.target.value } }))} /></td>
          <td><input aria-label={`Rejection reason for ${item.variantId}`} value={decision.reason} maxLength={300} onChange={(event) => setQcDecisions((current) => ({ ...current, [item.variantId]: { ...decision, reason: event.target.value } }))} placeholder="Required when rejecting" /></td>
        </tr>;
      })}</tbody></table></div>
      <label>Inspection notes<textarea required minLength={3} maxLength={1000} rows={3} value={qcNotes} onChange={(event) => setQcNotes(event.target.value)} /></label>
      <button className="admin-primary-button" type="button" disabled={busy || qcNotes.trim().length < 3} onClick={() => void inspectReceipt()}>COMPLETE QUALITY INSPECTION</button>
      <button className="text-button" type="button" onClick={() => setQcReceipt(null)}>Cancel inspection</button>
      <p className="admin-hint">Accepted quantities are posted to the stock ledger; rejected goods are not made sellable. The API requires an inspector different from the staff member who recorded the receipt.</p>
    </section>}
  </section>;
}
