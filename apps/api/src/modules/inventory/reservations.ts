import type { PoolClient } from 'pg';

export type ReservationRequest = { variantId: string; warehouseId: string; quantity: number };
export class InsufficientStockError extends Error {
  constructor(public readonly variantId: string) { super('Insufficient available stock'); this.name = 'InsufficientStockError'; }
}
export class ReservationStateError extends Error {
  constructor(message: string) { super(message); this.name = 'ReservationStateError'; }
}

function normalizeRequests(requests: readonly ReservationRequest[]): ReservationRequest[] {
  const grouped = new Map<string, ReservationRequest>();
  for (const request of requests) {
    if (!Number.isInteger(request.quantity) || request.quantity < 1) throw new TypeError('Reservation quantity must be a positive integer');
    const key = `${request.variantId}:${request.warehouseId}`;
    const existing = grouped.get(key);
    grouped.set(key, { ...request, quantity: (existing?.quantity ?? 0) + request.quantity });
  }
  return [...grouped.values()];
}

/** Caller must own the surrounding transaction and commit only after every line succeeds. */
export async function reserveStock(
  client: PoolClient,
  orderId: string,
  requests: readonly ReservationRequest[],
  expiresAt: Date,
): Promise<void> {
  for (const request of normalizeRequests(requests)) {
    const idempotencyKey = `reserve:${orderId}:${request.variantId}:${request.warehouseId}`;
    const existing = await client.query<{ quantity: number; status: string; expires_at: Date }>(
      'SELECT quantity, status, expires_at FROM public.stock_reservations WHERE idempotency_key = $1 FOR UPDATE', [idempotencyKey],
    );
    if (existing.rows[0]) {
      if (Number(existing.rows[0].quantity) === request.quantity && existing.rows[0].status === 'ACTIVE' && new Date(existing.rows[0].expires_at).getTime() > Date.now()) continue;
      throw new ReservationStateError('A reservation already exists in a different state or with a different quantity');
    }
    await client.query(
      'INSERT INTO public.stock_balances (variant_id, warehouse_id) VALUES ($1, $2) ON CONFLICT (variant_id, warehouse_id) DO NOTHING',
      [request.variantId, request.warehouseId],
    );
    const updated = await client.query(
      `UPDATE public.stock_balances
       SET reserved_qty = reserved_qty + $1, version = version + 1, updated_at = now()
       WHERE variant_id = $2 AND warehouse_id = $3 AND available_qty >= $1
       RETURNING id`,
      [request.quantity, request.variantId, request.warehouseId],
    );
    if (!updated.rows[0]) throw new InsufficientStockError(request.variantId);
    await client.query(
      `INSERT INTO public.stock_reservations (order_id, variant_id, warehouse_id, quantity, expires_at, idempotency_key)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [orderId, request.variantId, request.warehouseId, request.quantity, expiresAt, idempotencyKey],
    );
    await client.query(
      `INSERT INTO public.stock_ledger (variant_id, warehouse_id, movement_type, reserved_delta, reference_type, reference_id, idempotency_key)
       VALUES ($1, $2, 'RESERVE', $3, 'ORDER', $4, $5)`,
      [request.variantId, request.warehouseId, request.quantity, orderId, idempotencyKey],
    );
  }
}

async function transitionReservation(client: PoolClient, reservationId: string, target: 'RELEASED' | 'EXPIRED' | 'CONSUMED'): Promise<boolean> {
  const result = await client.query<{ variant_id: string; warehouse_id: string; quantity: number; status: string }>(
    'SELECT variant_id, warehouse_id, quantity, status FROM public.stock_reservations WHERE id = $1 FOR UPDATE', [reservationId],
  );
  const reservation = result.rows[0];
  if (!reservation) throw new ReservationStateError('Reservation not found');
  if (reservation.status !== 'ACTIVE') return false;
  const quantity = Number(reservation.quantity);
  const consume = target === 'CONSUMED';
  const balance = await client.query(
    `UPDATE public.stock_balances SET reserved_qty = reserved_qty - $1,
       on_hand_qty = on_hand_qty - CASE WHEN $2 THEN $1 ELSE 0 END,
       version = version + 1, updated_at = now()
     WHERE variant_id = $3 AND warehouse_id = $4 AND reserved_qty >= $1
       AND (NOT $2 OR on_hand_qty >= $1) RETURNING id`,
    [quantity, consume, reservation.variant_id, reservation.warehouse_id],
  );
  if (!balance.rows[0]) throw new ReservationStateError('Stock balance is inconsistent with reservation');
  await client.query(
    `UPDATE public.stock_reservations SET status = $1,
       consumed_at = CASE WHEN $1 = 'CONSUMED' THEN now() ELSE consumed_at END,
       released_at = CASE WHEN $1 IN ('RELEASED','EXPIRED') THEN now() ELSE released_at END
     WHERE id = $2`, [target, reservationId],
  );
  await client.query(
    `INSERT INTO public.stock_ledger (variant_id, warehouse_id, movement_type, quantity_delta, reserved_delta, reference_type, reference_id, idempotency_key)
     VALUES ($1, $2, $3, $4, $5, 'RESERVATION', $6, $7)`,
    [reservation.variant_id, reservation.warehouse_id, consume ? 'SALE' : 'RELEASE', consume ? -quantity : 0, -quantity, reservationId, `${target.toLowerCase()}:${reservationId}`],
  );
  return true;
}

/** Caller must own the surrounding transaction. */
export function releaseStockReservation(client: PoolClient, reservationId: string, expired = false): Promise<boolean> {
  return transitionReservation(client, reservationId, expired ? 'EXPIRED' : 'RELEASED');
}
/** Consume only after payment/order policy allows fulfilment; caller must own the transaction. */
export function consumeStockReservation(client: PoolClient, reservationId: string): Promise<boolean> {
  return transitionReservation(client, reservationId, 'CONSUMED');
}


/** Batch expiry worker. Each batch runs atomically and can be safely retried. */
export async function releaseExpiredReservations(database: import('pg').Pool, batchSize = 100): Promise<number> {
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 1000) throw new TypeError('Invalid expiry batch size');
  const client = await database.connect();
  try {
    await client.query('BEGIN');
    const due = await client.query<{ id: string }>(
      "SELECT id FROM public.stock_reservations WHERE status = 'ACTIVE' AND expires_at <= now() ORDER BY expires_at LIMIT $1 FOR UPDATE SKIP LOCKED",
      [batchSize],
    );
    let released = 0;
    for (const reservation of due.rows) {
      if (await releaseStockReservation(client, reservation.id, true)) released += 1;
    }
    await client.query('COMMIT');
    return released;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally { client.release(); }
}

/** Restock a previously consumed reservation exactly once after an approved refund/return. */
export async function restockConsumedReservation(
  client: PoolClient,
  reservationId: string,
  referenceId: string,
  actorId: string | null,
): Promise<boolean> {
  const result = await client.query<{ variant_id: string; warehouse_id: string; quantity: number; status: string }>(
    'SELECT variant_id, warehouse_id, quantity, status FROM public.stock_reservations WHERE id = $1 FOR UPDATE',
    [reservationId],
  );
  const reservation = result.rows[0];
  if (!reservation) throw new ReservationStateError('Reservation not found');
  if (reservation.status !== 'CONSUMED') throw new ReservationStateError('Only consumed stock can be restocked');
  const idempotencyKey = `restock:${reservationId}`;
  const existing = await client.query('SELECT id FROM public.stock_ledger WHERE idempotency_key = $1', [idempotencyKey]);
  if (existing.rows[0]) return false;
  const quantity = Number(reservation.quantity);
  const balance = await client.query(
    `UPDATE public.stock_balances SET on_hand_qty = on_hand_qty + $1,
       version = version + 1, updated_at = now()
     WHERE variant_id = $2 AND warehouse_id = $3 RETURNING id`,
    [quantity, reservation.variant_id, reservation.warehouse_id],
  );
  if (!balance.rows[0]) throw new ReservationStateError('Stock balance is missing for consumed reservation');
  await client.query(
    `INSERT INTO public.stock_ledger
      (variant_id, warehouse_id, movement_type, quantity_delta, reference_type, reference_id, idempotency_key, actor_id, reason_code)
     VALUES ($1,$2,'RETURN',$3,'REFUND',$4,$5,$6,'REFUND_RESTOCK')`,
    [reservation.variant_id, reservation.warehouse_id, quantity, referenceId, idempotencyKey, actorId],
  );
  return true;
}

/** Restock a physically received return item into sellable, quarantined, repair or write-off stock exactly once. */
export async function restockReturnItem(
  client: PoolClient,
  returnItemId: string,
  actorId: string,
): Promise<boolean> {
  const itemResult = await client.query<{
    quantity: number; disposition: string; variant_id: string; order_id: string;
  }>(
    `SELECT ri.quantity, ri.disposition, oi.variant_id, rr.order_id
     FROM public.return_items ri
     JOIN public.return_requests rr ON rr.id = ri.return_request_id
     JOIN public.order_items oi ON oi.id = ri.order_item_id
     WHERE ri.id = $1 FOR UPDATE OF ri`,
    [returnItemId],
  );
  const item = itemResult.rows[0];
  if (!item || !item.disposition) throw new ReservationStateError('Return item or disposition is missing');
  const reservation = await client.query<{ warehouse_id: string; quantity: number }>(
    `SELECT warehouse_id, quantity FROM public.stock_reservations
     WHERE order_id = $1 AND variant_id = $2 AND status = 'CONSUMED'
     ORDER BY created_at LIMIT 1 FOR UPDATE`,
    [item.order_id, item.variant_id],
  );
  const source = reservation.rows[0];
  if (!source || Number(item.quantity) > Number(source.quantity)) throw new ReservationStateError('Consumed source reservation is unavailable for return restock');
  const receiptKey = `return:${returnItemId}:receipt`;
  const existing = await client.query('SELECT id FROM public.stock_ledger WHERE idempotency_key = $1', [receiptKey]);
  if (existing.rows[0]) return false;
  const quantity = Number(item.quantity);
  const quarantine = item.disposition === 'QUARANTINE' || item.disposition === 'REPAIR';
  const balance = await client.query(
    `UPDATE public.stock_balances SET on_hand_qty = on_hand_qty + $1,
       blocked_qty = blocked_qty + $2, version = version + 1, updated_at = now()
     WHERE variant_id = $3 AND warehouse_id = $4 RETURNING id`,
    [quantity, quarantine ? quantity : 0, item.variant_id, source.warehouse_id],
  );
  if (!balance.rows[0]) throw new ReservationStateError('Stock balance is missing for returned item');
  await client.query(
    `INSERT INTO public.stock_ledger
      (variant_id, warehouse_id, movement_type, quantity_delta, blocked_delta, reference_type, reference_id, idempotency_key, actor_id, reason_code)
     VALUES ($1,$2,'RETURN',$3,$4,'RETURN_ITEM',$5,$6,$7,$8)`,
    [item.variant_id, source.warehouse_id, quantity, quarantine ? quantity : 0, returnItemId, receiptKey, actorId, item.disposition],
  );
  if (item.disposition === 'WRITE_OFF') {
    await client.query(
      `UPDATE public.stock_balances SET on_hand_qty = on_hand_qty - $1,
         version = version + 1, updated_at = now()
       WHERE variant_id = $2 AND warehouse_id = $3`,
      [quantity, item.variant_id, source.warehouse_id],
    );
    await client.query(
      `INSERT INTO public.stock_ledger
        (variant_id, warehouse_id, movement_type, quantity_delta, reference_type, reference_id, idempotency_key, actor_id, reason_code)
       VALUES ($1,$2,'WRITE_OFF',$3,'RETURN_ITEM',$4,$5,$6,'RETURN_WRITE_OFF')`,
      [item.variant_id, source.warehouse_id, -quantity, returnItemId, `return:${returnItemId}:writeoff`, actorId],
    );
  }
  return true;
}
