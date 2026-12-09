import type { PoolClient } from 'pg';

export type ReservationRequest = { variantId: string; warehouseId: string; quantity: number };
export class InsufficientStockError extends Error {
  constructor(public readonly variantId: string) { super('Insufficient available stock'); this.name = 'InsufficientStockError'; }
}

/** Caller must own the surrounding transaction and commit only after every line succeeds. */
export async function reserveStock(
  client: PoolClient,
  orderId: string,
  requests: readonly ReservationRequest[],
  expiresAt: Date,
): Promise<void> {
  for (const request of requests) {
    if (!Number.isInteger(request.quantity) || request.quantity < 1) throw new TypeError('Reservation quantity must be a positive integer');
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
    const idempotencyKey = `reserve:${orderId}:${request.variantId}:${request.warehouseId}`;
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
