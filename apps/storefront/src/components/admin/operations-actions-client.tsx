'use client';

import { useState, type FormEvent } from 'react';

type Warehouse = { id: string; code: string; name: string };
type Balance = { variantId?: string; id: string; productName: string; sku: string; warehouseCode: string; availableQty: number };

export function OperationsActionsClient({ warehouses, balances, selectedWarehouseId, onChanged }: {
  warehouses: Warehouse[];
  balances: Balance[];
  selectedWarehouseId: string;
  onChanged: () => void;
}) {
  const [variantId, setVariantId] = useState('');
  const [quantityDelta, setQuantityDelta] = useState('1');
  const [reason, setReason] = useState('');
  const [destinationWarehouseId, setDestinationWarehouseId] = useState('');
  const [transferQuantity, setTransferQuantity] = useState('1');
  const [physicalQuantity, setPhysicalQuantity] = useState('');
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [transferId, setTransferId] = useState('');
  const [countId, setCountId] = useState('');

  async function send(path: string, body: unknown) {
    const response = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store' });
    const payload = await response.json() as { data?: Record<string, unknown>; error?: { message?: string } };
    if (!response.ok) throw new Error(payload.error?.message ?? 'The operation could not be completed.');
    return payload.data ?? {};
  }

  async function adjust(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy('adjust'); setError(''); setMessage('');
    try {
      const result = await send('/api/admin/operations/stock-adjustments', {
        warehouseId: selectedWarehouseId, variantId, quantityDelta: Number(quantityDelta),
        reasonCode: reason, idempotencyKey: `stock-adjust-${crypto.randomUUID()}`,
      });
      setMessage(result.replayed ? 'Adjustment already recorded; no duplicate movement was created.' : 'Stock adjustment recorded in the ledger.');
      setReason(''); onChanged();
    } catch (e) { setError(e instanceof Error ? e.message : 'Adjustment failed.'); }
    finally { setBusy(''); }
  }

  async function createTransfer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy('transfer'); setError(''); setMessage('');
    try {
      const result = await send('/api/admin/operations/transfers', {
        idempotencyKey: `transfer-${crypto.randomUUID()}`, sourceWarehouseId: selectedWarehouseId, destinationWarehouseId, reason,
        items: [{ variantId, quantity: Number(transferQuantity) }],
      });
      setTransferId(String(result.transferId ?? ''));
      setMessage(`Transfer ${String(result.transferNumber ?? '')} created as a draft. A different warehouse operator must dispatch it.`);
      setReason('');
    } catch (e) { setError(e instanceof Error ? e.message : 'Transfer creation failed.'); }
    finally { setBusy(''); }
  }

  async function dispatchTransfer() {
    setBusy('dispatch'); setError(''); setMessage('');
    try {
      await send(`/api/admin/operations/transfers/${transferId}/dispatch`, { sourceWarehouseId: selectedWarehouseId });
      setMessage('Transfer dispatched. Destination warehouse must confirm the complete receipt.');
      onChanged();
    } catch (e) { setError(e instanceof Error ? e.message : 'Dispatch failed.'); }
    finally { setBusy(''); }
  }

  async function startCount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy('count'); setError(''); setMessage('');
    try {
      const created = await send('/api/admin/operations/cycle-counts', { idempotencyKey: `cycle-count-${crypto.randomUUID()}`, warehouseId: selectedWarehouseId, variantIds: [variantId] });
      const id = String(created.countId ?? ''); setCountId(id);
      await send(`/api/admin/operations/cycle-counts/${id}/submit`, {
        warehouseId: selectedWarehouseId, items: [{ variantId, countedQuantity: Number(physicalQuantity), reasonCode: 'CYCLE_COUNT_VARIANCE' }],
      });
      setMessage('Cycle count submitted. Variance approval is reserved for a different staff member.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Cycle count failed.'); }
    finally { setBusy(''); }
  }

  const selectedBalance = balances.find((item) => item.variantId === variantId);
  return <section className="admin-panel" aria-labelledby="inventory-actions-title">
    <div className="admin-list-heading"><div><p className="eyebrow">CONTROLLED WRITE WORKFLOWS</p><h2 id="inventory-actions-title">Warehouse actions</h2></div></div>
    {message && <p className="admin-hint" role="status">{message}</p>}
    {error && <p className="admin-error" role="alert">{error}</p>}
    <label>SKU / variant
      <select value={variantId} onChange={(event) => setVariantId(event.target.value)} required>
        <option value="">Select a SKU</option>
        {balances.map((item) => <option key={item.variantId} value={item.variantId ?? ''}>{item.productName} · {item.sku} · available {item.availableQty}</option>)}
      </select>
    </label>
    {!selectedBalance && <p className="admin-hint">Choose a SKU with an existing balance in the selected warehouse.</p>}
    <div className="admin-grid">
      <form className="admin-panel" onSubmit={adjust}>
        <h3>Stock adjustment</h3>
        <label>Quantity change (+/-)<input type="number" step="1" min="-100000" max="100000" value={quantityDelta} onChange={(event) => setQuantityDelta(event.target.value)} required /></label>
        <label>Reason code<input value={reason} onChange={(event) => setReason(event.target.value)} minLength={3} maxLength={80} required placeholder="DAMAGE, RECOUNT_CORRECTION…" /></label>
        <button className="admin-primary-button" type="submit" disabled={!variantId || !selectedWarehouseId || busy !== ''}> {busy === 'adjust' ? 'Saving…' : 'Post adjustment'} </button>
      </form>
      <form className="admin-panel" onSubmit={createTransfer}>
        <h3>Warehouse transfer</h3>
        <label>Destination warehouse<select value={destinationWarehouseId} onChange={(event) => setDestinationWarehouseId(event.target.value)} required><option value="">Select destination</option>{warehouses.filter((item) => item.id !== selectedWarehouseId).map((item) => <option key={item.id} value={item.id}>{item.name} ({item.code})</option>)}</select></label>
        <label>Quantity<input type="number" min="1" max="100000" step="1" value={transferQuantity} onChange={(event) => setTransferQuantity(event.target.value)} required /></label>
        <label>Reason<input value={reason} onChange={(event) => setReason(event.target.value)} minLength={3} maxLength={500} required /></label>
        <button className="admin-primary-button" type="submit" disabled={!variantId || !destinationWarehouseId || busy !== ''}> {busy === 'transfer' ? 'Creating…' : 'Create draft transfer'} </button>
        {transferId && <button className="admin-secondary-button" type="button" onClick={() => void dispatchTransfer()} disabled={busy !== ''}>{busy === 'dispatch' ? 'Dispatching…' : 'Dispatch (independent operator)'}</button>}
      </form>
      <form className="admin-panel" onSubmit={startCount}>
        <h3>Cycle count</h3>
        <label>Physical quantity<input type="number" min="0" max="1000000" step="1" value={physicalQuantity} onChange={(event) => setPhysicalQuantity(event.target.value)} required /></label>
        <p className="admin-hint">The system captures the stock version at count start. Any concurrent stock movement blocks approval until reconciled.</p>
        <button className="admin-primary-button" type="submit" disabled={!variantId || physicalQuantity === '' || busy !== ''}>{busy === 'count' ? 'Submitting…' : 'Submit physical count'}</button>
        {countId && <small>Count reference: {countId}</small>}
      </form>
    </div>
  </section>;
}
