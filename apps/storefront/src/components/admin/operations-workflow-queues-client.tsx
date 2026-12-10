'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';

type Item = { variantId: string; quantity?: number; receivedQuantity?: number; systemQuantity?: number; countedQuantity?: number; acceptedQuantity?: number; rejectedQuantity?: number; reasonCode?: string | null };
type Transfer = { id: string; transferNumber: string; status: string; sourceWarehouseId: string; destinationWarehouseId: string; sourceWarehouseName: string; destinationWarehouseName: string; items: Item[] };
type Count = { id: string; countNumber: string; status: string; submittedBy: string | null; itemCount: number; items: Item[] };
type PurchaseOrder = { id: string; poNumber: string; status: string; supplierName: string; warehouseName: string; totalMinor: string };
type Receipt = { id: string; receiptNumber: string; purchaseOrderNumber: string; status: string; warehouseName: string; items: Item[] };
type Supplier = { id: string; supplierCode: string; legalName: string };
type Variant = { variantId: string; sku: string; productName: string; variantName: string };
type PurchaseOrderDetail = { id: string; poNumber: string; status: string; supplierName: string; warehouseName: string; items: Array<{ variantId: string; sku: string; productName: string; orderedQuantity: number; receivedQuantity: number; outstandingQuantity: number; unitCostMinor: string; taxMinor: string }> };
type PurchaseLineDraft = { variantId: string; quantity: string; unitCostMinor: string; taxMinor: string };

export function OperationsWorkflowQueuesClient({ warehouseId, onChanged }: { warehouseId: string; onChanged: () => void }) {
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [counts, setCounts] = useState<Count[]>([]);
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [variants, setVariants] = useState<Variant[]>([]);
  const [poSupplierId, setPoSupplierId] = useState('');
  const [poLines, setPoLines] = useState<PurchaseLineDraft[]>([{ variantId: '', quantity: '1', unitCostMinor: '0', taxMinor: '0' }]);
  const [poExpectedAt, setPoExpectedAt] = useState('');
  const [receiptDetail, setReceiptDetail] = useState<PurchaseOrderDetail | null>(null);
  const [receiptQuantities, setReceiptQuantities] = useState<Record<string, string>>({});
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
      '/api/admin/operations/suppliers',
      '/api/admin/operations/purchase-order-variants',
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
      receiptQueue = { ok: false, data: [] as unknown[] },
      supplierQueue = { ok: false, data: [] as unknown[] },
      variantQueue = { ok: false, data: [] as unknown[] }] = responses;
    setTransfers(transferQueue.data as Transfer[]);
    setCounts(countQueue.data as Count[]);
    setOrders(orderQueue.data as PurchaseOrder[]);
    setReceipts(receiptQueue.data as Receipt[]);
    setSuppliers(supplierQueue.ok ? supplierQueue.data as Supplier[] : []);
    setVariants(variantQueue.ok ? variantQueue.data as Variant[] : []);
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


  async function createPurchaseOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy('po-create'); setError(''); setMessage('');
    try {
      const created = await send('/api/admin/operations/purchase-orders', {
        idempotencyKey: 'purchase-order-' + crypto.randomUUID(),
        supplierId: poSupplierId, warehouseId,
        ...(poExpectedAt ? { expectedAt: new Date(poExpectedAt).toISOString() } : {}),
        items: poLines.map((line) => ({ variantId: line.variantId, quantity: Number(line.quantity), unitCostMinor: Number(line.unitCostMinor), taxMinor: Number(line.taxMinor) })),
      });
      await load(); onChanged();
      setMessage('Purchase order ' + String(created.poNumber ?? '') + ' submitted for independent maker-checker approval.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Purchase order creation failed.'); }
    finally { setBusy(''); }
  }

  async function openReceiptOrder(purchaseOrderId: string) {
    setBusy('receipt-load'); setError(''); setMessage('');
    try {
      const response = await fetch('/api/admin/operations/purchase-orders/' + encodeURIComponent(purchaseOrderId), { cache: 'no-store' });
      const payload = await response.json() as { data?: PurchaseOrderDetail; error?: { message?: string } };
      if (!response.ok || !payload.data) throw new Error(payload.error?.message ?? 'Purchase order detail is unavailable.');
      setReceiptDetail(payload.data);
      setReceiptQuantities(Object.fromEntries(payload.data.items.map((item) => [item.variantId, String(item.outstandingQuantity)])));
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load purchase order detail.'); }
    finally { setBusy(''); }
  }

  async function submitReceipt(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!receiptDetail) return;
    const items = receiptDetail.items.map((item) => ({ variantId: item.variantId, receivedQuantity: Number(receiptQuantities[item.variantId] ?? 0) }));
    if (!items.some((item) => item.receivedQuantity > 0)) { setError('Enter at least one positive received quantity.'); return; }
    setBusy('receipt'); setError(''); setMessage('');
    try {
      const result = await send('/api/admin/operations/purchase-orders/' + receiptDetail.id + '/receipts', {
        idempotencyKey: 'goods-receipt-' + crypto.randomUUID(), items,
      });
      setReceiptDetail(null); setReceiptQuantities({});
      await load(); onChanged();
      setMessage('Goods receipt ' + String(result.receiptNumber ?? '') + ' recorded and queued for quality inspection.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Goods receipt failed.'); }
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

    {suppliers.length > 0 && variants.length > 0 && <form className="admin-panel" onSubmit={createPurchaseOrder}>
      <h3>Create purchase order</h3>
      <div className="admin-grid">
        <label>Supplier<select required value={poSupplierId} onChange={(event) => setPoSupplierId(event.target.value)}><option value="">Choose supplier</option>{suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.supplierCode} · {supplier.legalName}</option>)}</select></label>
        <label>Expected delivery<input type="datetime-local" value={poExpectedAt} onChange={(event) => setPoExpectedAt(event.target.value)} /></label>
        {poLines.map((line, index) => <fieldset className="admin-panel" key={index}><legend>SKU line {index + 1}</legend>
          <label>Catalogue variant<select required value={line.variantId} onChange={(event) => setPoLines(poLines.map((item, i) => i === index ? { ...item, variantId: event.target.value } : item))}><option value="">Choose catalogue variant</option>{variants.map((variant) => <option key={variant.variantId} value={variant.variantId}>{variant.productName} · {variant.sku} {variant.variantName}</option>)}</select></label>
          <label>Quantity<input type="number" min="1" max="100000" step="1" value={line.quantity} onChange={(event) => setPoLines(poLines.map((item, i) => i === index ? { ...item, quantity: event.target.value } : item))} required /></label>
          <label>Unit cost (paise)<input type="number" min="0" max="1000000000" step="1" value={line.unitCostMinor} onChange={(event) => setPoLines(poLines.map((item, i) => i === index ? { ...item, unitCostMinor: event.target.value } : item))} required /></label>
          <label>Line tax (paise)<input type="number" min="0" max="1000000000" step="1" value={line.taxMinor} onChange={(event) => setPoLines(poLines.map((item, i) => i === index ? { ...item, taxMinor: event.target.value } : item))} required /></label>
          {poLines.length > 1 && <button className="admin-secondary-button" type="button" onClick={() => setPoLines(poLines.filter((_, i) => i !== index))}>Remove SKU line</button>}
        </fieldset>)}
        <button className="admin-secondary-button" type="button" onClick={() => setPoLines([...poLines, { variantId: '', quantity: '1', unitCostMinor: '0', taxMinor: '0' }])} disabled={poLines.length >= 20}>Add SKU line</button>
      </div>
      <p className="admin-hint">Purchase orders enter PENDING_APPROVAL. A different staff member must approve before goods can be received.</p>
      <button className="admin-primary-button" type="submit" disabled={busy !== '' || !warehouseId || !poSupplierId || poLines.some((line) => !line.variantId || Number(line.quantity) < 1)}>{busy === 'po-create' ? 'Submitting…' : 'Submit purchase order'}</button>
    </form>}
    {orders.some((item) => ['APPROVED','SENT','PARTIALLY_RECEIVED'].includes(item.status)) && <section className="admin-panel">
      <h3>Record goods receipt</h3>
      <label>Approved purchase order<select value={receiptDetail?.id ?? ''} onChange={(event) => event.target.value ? void openReceiptOrder(event.target.value) : setReceiptDetail(null)}><option value="">Choose purchase order</option>{orders.filter((item) => ['APPROVED','SENT','PARTIALLY_RECEIVED'].includes(item.status)).map((item) => <option key={item.id} value={item.id}>{item.poNumber} · {item.supplierName} · {item.status}</option>)}</select></label>
      {receiptDetail && <form onSubmit={submitReceipt}>
        <p>{receiptDetail.supplierName} · {receiptDetail.warehouseName}</p>
        <div className="admin-table-wrap"><table><thead><tr><th>SKU</th><th>Outstanding</th><th>Received now</th></tr></thead><tbody>
          {receiptDetail.items.map((item) => <tr key={item.variantId}><td>{item.productName}<small>{item.sku}</small></td><td>{item.outstandingQuantity}</td><td><input aria-label={'Received quantity for ' + item.sku} type="number" min="0" max={item.outstandingQuantity} step="1" value={receiptQuantities[item.variantId] ?? '0'} onChange={(event) => setReceiptQuantities({ ...receiptQuantities, [item.variantId]: event.target.value })} /></td></tr>)}
        </tbody></table></div>
        <p className="admin-hint">Enter zero for SKUs not included in this delivery. Every SKU must be represented; received quantities cannot exceed outstanding quantities.</p>
        <button className="admin-primary-button" type="submit" disabled={busy !== ''}>{busy === 'receipt' ? 'Recording…' : 'Record goods received'}</button>
      </form>}
    </section>}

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
