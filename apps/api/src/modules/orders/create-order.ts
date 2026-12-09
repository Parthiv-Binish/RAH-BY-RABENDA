import type { PoolClient } from 'pg';
import { reserveStock, type ReservationRequest } from '../inventory/reservations.js';

export type OrderLineInput = {
  productId: string;
  variantId: string;
  sku: string;
  productName: string;
  variantSnapshot: Record<string, unknown>;
  quantity: number;
  unitPriceMinor: number;
  discountMinor: number;
  taxMinor: number;
};

export type OrderTotals = {
  subtotalMinor: number;
  discountMinor: number;
  taxMinor: number;
  itemTaxMinor: number;
  shippingTaxMinor: number;
  shippingTaxInclusive: boolean;
  itemsTotalMinor: number;
  shippingMinor: number;
  grandTotalMinor: number;
};

export function calculateOrderTotals(
  items: readonly Pick<OrderLineInput, 'quantity' | 'unitPriceMinor' | 'discountMinor' | 'taxMinor'>[],
  shippingMinor: number,
  priceTaxMode: 'INCLUSIVE' | 'EXCLUSIVE' = 'EXCLUSIVE',
  shippingTaxMinor = 0,
  shippingTaxMode: 'INCLUSIVE' | 'EXCLUSIVE' = 'EXCLUSIVE',
): OrderTotals {
  if (!Number.isSafeInteger(shippingMinor) || shippingMinor < 0) throw new TypeError('Shipping amount must be a non-negative integer in paise');
  if (!Number.isSafeInteger(shippingTaxMinor) || shippingTaxMinor < 0) throw new TypeError('Shipping tax must be a non-negative integer in paise');
  let subtotalMinor = 0;
  let discountMinor = 0;
  let taxMinor = 0;
  for (const item of items) {
    if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 10) throw new TypeError('Order quantity is outside the allowed range');
    if (!Number.isSafeInteger(item.unitPriceMinor) || item.unitPriceMinor <= 0) throw new TypeError('Unit price must be a positive integer in paise');
    if (!Number.isSafeInteger(item.discountMinor) || item.discountMinor < 0 || item.discountMinor > item.unitPriceMinor * item.quantity) throw new TypeError('Line discount is invalid');
    if (!Number.isSafeInteger(item.taxMinor) || item.taxMinor < 0) throw new TypeError('Line tax must be a non-negative integer in paise');
    const lineSubtotal = item.unitPriceMinor * item.quantity;
    subtotalMinor += lineSubtotal;
    discountMinor += item.discountMinor;
    taxMinor += item.taxMinor;
    if (![subtotalMinor, discountMinor, taxMinor].every(Number.isSafeInteger)) throw new RangeError('Order amount exceeds the supported range');
  }
  if (items.length === 0) throw new TypeError('An order must contain at least one item');
  if (discountMinor > subtotalMinor) throw new TypeError('Order discount cannot exceed subtotal');
  const itemTaxMinor = taxMinor;
  const totalTaxMinor = itemTaxMinor + shippingTaxMinor;
  const itemsTotalMinor = subtotalMinor - discountMinor + (priceTaxMode === 'INCLUSIVE' ? 0 : itemTaxMinor);
  const grandTotalMinor = itemsTotalMinor + shippingMinor + (shippingTaxMode === 'INCLUSIVE' ? 0 : shippingTaxMinor);
  if (!Number.isSafeInteger(totalTaxMinor) || !Number.isSafeInteger(itemsTotalMinor) || !Number.isSafeInteger(grandTotalMinor) || grandTotalMinor <= 0) {
    throw new RangeError('Order total is outside the supported range');
  }
  return { subtotalMinor, discountMinor, taxMinor: totalTaxMinor, itemTaxMinor, shippingTaxMinor, shippingTaxInclusive: shippingTaxMode === 'INCLUSIVE', itemsTotalMinor, shippingMinor, grandTotalMinor };
}

export type CreateOrderInput = {
  customerId: string;
  cartId: string;
  orderNumber: string;
  idempotencyKey: string;
  customerNote?: string | null;
  items: OrderLineInput[];
  totals: OrderTotals;
  priceTaxMode: 'INCLUSIVE' | 'EXCLUSIVE';
  shippingTaxMode: 'INCLUSIVE' | 'EXCLUSIVE';
  shippingAddressSnapshot: Record<string, unknown>;
  billingAddressSnapshot: Record<string, unknown>;
  reservations: ReservationRequest[];
  reservationExpiresAt: Date;
};

export type CreatedOrder = { id: string; orderNumber: string; totals: OrderTotals };

/** Caller owns BEGIN/COMMIT/ROLLBACK; all order, address, stock and cart writes share that transaction. */
export async function createOrderFromValidatedCheckout(
  client: PoolClient,
  input: CreateOrderInput,
): Promise<CreatedOrder> {
  if (!input.idempotencyKey || input.idempotencyKey.length > 200) throw new TypeError('Order idempotency key is invalid');
  const recomputed = calculateOrderTotals(input.items, input.totals.shippingMinor, input.priceTaxMode, input.totals.shippingTaxMinor, input.shippingTaxMode);
  if (Object.keys(recomputed).some((key) => recomputed[key as keyof OrderTotals] !== input.totals[key as keyof OrderTotals])) throw new TypeError('Order totals do not match line items');
  if (!(input.reservationExpiresAt instanceof Date) || !Number.isFinite(input.reservationExpiresAt.getTime()) || input.reservationExpiresAt.getTime() <= Date.now()) throw new TypeError('Stock reservation expiry must be in the future');
  const reservationQuantity = new Map<string, number>();
  for (const reservation of input.reservations) {
    const current = reservationQuantity.get(reservation.variantId) ?? 0;
    reservationQuantity.set(reservation.variantId, current + reservation.quantity);
  }
  for (const item of input.items) {
    if (reservationQuantity.get(item.variantId) !== item.quantity) throw new TypeError('Stock reservations do not match order quantities');
  }
  if (input.reservations.length !== input.items.length) throw new TypeError('Every order line must have exactly one stock reservation');

  const inserted = await client.query<{ id: string; order_number: string }>(
    `INSERT INTO public.orders
      (order_number, customer_id, channel, subtotal_minor, discount_minor, tax_minor, shipping_minor,
       grand_total_minor, customer_note, idempotency_key, prices_tax_inclusive, shipping_tax_minor, shipping_tax_inclusive)
     VALUES ($1,$2,'WEB',$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
     RETURNING id, order_number`,
    [input.orderNumber, input.customerId, input.totals.subtotalMinor, input.totals.discountMinor,
      input.totals.taxMinor, input.totals.shippingMinor, input.totals.grandTotalMinor,
      input.customerNote ?? null, input.idempotencyKey, input.priceTaxMode === 'INCLUSIVE', input.totals.shippingTaxMinor, input.totals.shippingTaxInclusive],
  );
  const order = inserted.rows[0];
  if (!order) throw new Error('Order insert returned no row');

  for (const item of input.items) {
    const lineTotalMinor = item.unitPriceMinor * item.quantity - item.discountMinor + (input.priceTaxMode === 'INCLUSIVE' ? 0 : item.taxMinor);
    await client.query(
      `INSERT INTO public.order_items
        (order_id, product_id, variant_id, sku_snapshot, product_name_snapshot, variant_snapshot,
         quantity, unit_price_minor, discount_minor, tax_minor, line_total_minor)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10,$11)`,
      [order.id, item.productId, item.variantId, item.sku, item.productName, JSON.stringify(item.variantSnapshot),
        item.quantity, item.unitPriceMinor, item.discountMinor, item.taxMinor, lineTotalMinor],
    );
  }

  await client.query(
    `INSERT INTO public.order_address_snapshots (order_id, address_kind, address_snapshot)
     VALUES ($1,'SHIPPING',$2::jsonb),($1,'BILLING',$3::jsonb)`,
    [order.id, JSON.stringify(input.shippingAddressSnapshot), JSON.stringify(input.billingAddressSnapshot)],
  );

  await reserveStock(client, order.id, input.reservations, input.reservationExpiresAt);
  await client.query(
    `INSERT INTO public.order_events (order_id, event_type, from_status, to_status, note, metadata)
     VALUES ($1,'ORDER_PLACED',NULL,'PLACED','Order created from validated checkout',$2::jsonb)`,
    [order.id, JSON.stringify({ channel: 'WEB', itemCount: input.items.length })],
  );
  const cart = await client.query(
    `UPDATE public.carts SET status = 'CONVERTED', updated_at = now()
     WHERE id = $1 AND customer_id = $2 AND status = 'ACTIVE' RETURNING id`,
    [input.cartId, input.customerId],
  );
  if (!cart.rows[0]) throw new Error('Active customer cart changed during order creation');
  return { id: order.id, orderNumber: order.order_number, totals: input.totals };
}
