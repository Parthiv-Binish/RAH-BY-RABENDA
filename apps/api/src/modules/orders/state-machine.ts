import type { PoolClient } from 'pg';

export const ORDER_STATUSES = [
  'PLACED', 'CONFIRMED', 'PROCESSING', 'PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY',
  'DELIVERED', 'ON_HOLD', 'CANCEL_REQUESTED', 'CANCELLED', 'DELIVERY_FAILED',
  'RTO_INITIATED', 'RTO_RECEIVED',
] as const;
export type OrderStatus = typeof ORDER_STATUSES[number];

const transitions: Record<OrderStatus, readonly OrderStatus[]> = {
  PLACED: ['CONFIRMED', 'ON_HOLD', 'CANCEL_REQUESTED', 'CANCELLED'],
  CONFIRMED: ['PROCESSING', 'ON_HOLD', 'CANCEL_REQUESTED', 'CANCELLED'],
  PROCESSING: ['PACKED', 'ON_HOLD', 'CANCEL_REQUESTED'],
  PACKED: ['SHIPPED', 'ON_HOLD', 'CANCEL_REQUESTED'],
  SHIPPED: ['OUT_FOR_DELIVERY', 'DELIVERY_FAILED', 'RTO_INITIATED'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'DELIVERY_FAILED', 'RTO_INITIATED'],
  DELIVERED: [],
  ON_HOLD: ['CONFIRMED', 'PROCESSING', 'CANCEL_REQUESTED', 'CANCELLED'],
  CANCEL_REQUESTED: ['PLACED', 'CONFIRMED', 'PROCESSING', 'PACKED', 'CANCELLED', 'ON_HOLD'],
  CANCELLED: [],
  DELIVERY_FAILED: ['SHIPPED', 'RTO_INITIATED', 'ON_HOLD'],
  RTO_INITIATED: ['RTO_RECEIVED'],
  RTO_RECEIVED: [],
};

export class OrderNotFoundError extends Error {
  constructor() { super('Order not found'); this.name = 'OrderNotFoundError'; }
}
export class InvalidOrderTransitionError extends Error {
  constructor(public readonly from: OrderStatus, public readonly to: OrderStatus) {
    super(`Order cannot transition from ${from} to ${to}`);
    this.name = 'InvalidOrderTransitionError';
  }
}

export function canTransitionOrder(from: OrderStatus, to: OrderStatus): boolean {
  return transitions[from].includes(to);
}

/** Caller owns the transaction; order update and immutable event are committed together. */
export async function transitionOrderStatus(
  client: PoolClient,
  orderId: string,
  to: OrderStatus,
  options: { actorId?: string | null; note?: string | null; metadata?: Record<string, unknown> } = {},
): Promise<{ id: string; orderNumber: string; from: OrderStatus; to: OrderStatus }> {
  const result = await client.query<{ id: string; order_number: string; order_status: OrderStatus }>(
    'SELECT id, order_number, order_status FROM public.orders WHERE id = $1 FOR UPDATE',
    [orderId],
  );
  const order = result.rows[0];
  if (!order) throw new OrderNotFoundError();
  if (!canTransitionOrder(order.order_status, to)) throw new InvalidOrderTransitionError(order.order_status, to);

  await client.query(
    'UPDATE public.orders SET order_status = $1, updated_at = now() WHERE id = $2',
    [to, orderId],
  );
  await client.query(
    `INSERT INTO public.order_events (order_id, event_type, from_status, to_status, actor_id, note, metadata)
     VALUES ($1, 'ORDER_STATUS_CHANGED', $2, $3, $4, $5, $6::jsonb)`,
    [orderId, order.order_status, to, options.actorId ?? null, options.note ?? null, JSON.stringify(options.metadata ?? {})],
  );
  return { id: order.id, orderNumber: order.order_number, from: order.order_status, to };
}
