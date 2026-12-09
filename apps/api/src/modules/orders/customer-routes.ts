import type { FastifyPluginAsync } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { requireIdentity } from '../identity/oidc.js';
import { decodeOrderCursor, encodeOrderCursor } from './order-cursor.js';

type Options = { database: Pool | null };
const listSchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().min(1).max(500).optional(),
});

async function resolveCustomer(database: Pool, issuer: string, subject: string): Promise<string | null> {
  const result = await database.query<{ id: string }>(
    "SELECT id FROM public.app_users WHERE auth_issuer = $1 AND auth_subject = $2 AND user_type = 'CUSTOMER' AND status = 'ACTIVE' LIMIT 1",
    [issuer, subject],
  );
  return result.rows[0]?.id ?? null;
}

export const customerOrderRoutes: FastifyPluginAsync<Options> = async (app, { database }) => {
  app.addHook('preHandler', requireIdentity);

  app.get('/', async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'ORDERS_UNAVAILABLE', message: 'Orders are unavailable' } });
    const parsed = listSchema.safeParse(request.query);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid order list query' } });
    const cursor = decodeOrderCursor(parsed.data.cursor);
    if (parsed.data.cursor && !cursor) return reply.code(400).send({ error: { code: 'CURSOR_INVALID', message: 'Order cursor is invalid' } });
    const customerId = await resolveCustomer(database, request.identity.issuer, request.identity.subject);
    if (!customerId) return reply.code(403).send({ error: { code: 'CUSTOMER_NOT_PROVISIONED', message: 'Customer account is not provisioned' } });
    const result = await database.query<{
      id: string; order_number: string; order_status: string; payment_status: string;
      grand_total_minor: string; currency: string; created_at: Date;
    }>(
      `SELECT o.id, o.order_number, o.order_status, o.payment_status,
        o.grand_total_minor::text, 'INR'::text AS currency, o.created_at
       FROM public.orders o
       WHERE o.customer_id = $1
         AND ($2::timestamptz IS NULL OR (o.created_at, o.id) < ($2::timestamptz, $3::uuid))
       ORDER BY o.created_at DESC, o.id DESC LIMIT $4`,
      [customerId, cursor?.createdAt ?? null, cursor?.id ?? null, parsed.data.limit + 1],
    );
    const hasMore = result.rows.length > parsed.data.limit;
    const rows = hasMore ? result.rows.slice(0, parsed.data.limit) : result.rows;
    const last = rows.at(-1);
    return reply.send({ data: rows.map((row) => ({
      id: row.id, orderNumber: row.order_number, orderStatus: row.order_status,
      paymentStatus: row.payment_status, grandTotalMinor: row.grand_total_minor,
      currency: row.currency, createdAt: row.created_at,
    })), nextCursor: hasMore && last ? encodeOrderCursor({ createdAt: last.created_at, id: last.id }) : null });
  });

  app.get<{ Params: { orderId: string } }>('/:orderId', async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'ORDERS_UNAVAILABLE', message: 'Orders are unavailable' } });
    const orderId = z.string().uuid().safeParse(request.params.orderId);
    if (!orderId.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid order id' } });
    const customerId = await resolveCustomer(database, request.identity.issuer, request.identity.subject);
    if (!customerId) return reply.code(403).send({ error: { code: 'CUSTOMER_NOT_PROVISIONED', message: 'Customer account is not provisioned' } });
    const order = await database.query(
      `SELECT id, order_number AS "orderNumber", order_status AS "orderStatus",
        payment_status AS "paymentStatus", subtotal_minor::text AS "subtotalMinor",
        discount_minor::text AS "discountMinor", tax_minor::text AS "taxMinor",
        shipping_minor::text AS "shippingMinor", shipping_tax_minor::text AS "shippingTaxMinor",
        grand_total_minor::text AS "grandTotalMinor", prices_tax_inclusive AS "pricesTaxInclusive",
        shipping_tax_inclusive AS "shippingTaxInclusive", customer_note AS "customerNote",
        created_at AS "createdAt", updated_at AS "updatedAt"
       FROM public.orders WHERE id = $1 AND customer_id = $2`,
      [orderId.data, customerId],
    );
    if (!order.rows[0]) return reply.code(404).send({ error: { code: 'ORDER_NOT_FOUND', message: 'Order not found' } });
    const [items, addresses, events] = await Promise.all([
      database.query(
        `SELECT sku_snapshot AS sku, product_name_snapshot AS "productName",
          variant_snapshot AS "variantSnapshot", quantity, unit_price_minor::text AS "unitPriceMinor",
          discount_minor::text AS "discountMinor", tax_minor::text AS "taxMinor",
          line_total_minor::text AS "lineTotalMinor"
         FROM public.order_items WHERE order_id = $1 ORDER BY created_at`,
        [orderId.data],
      ),
      database.query(
        `SELECT address_kind AS kind, address_snapshot AS address
         FROM public.order_address_snapshots WHERE order_id = $1 ORDER BY address_kind`,
        [orderId.data],
      ),
      database.query(
        `SELECT event_type AS type, from_status AS "fromStatus", to_status AS "toStatus", created_at AS "createdAt"
         FROM public.order_events
         WHERE order_id = $1 AND event_type IN (
           'ORDER_PLACED','ORDER_STATUS_CHANGED','PAYMENT_AUTHORIZED','PAYMENT_CAPTURED',
           'SHIPMENT_DISPATCHED','DELIVERY_ATTEMPT_FAILED','ORDER_DELIVERED','ORDER_CANCELLED'
         )
         ORDER BY created_at`,
        [orderId.data],
      ),
    ]);
    return reply.send({ data: { ...order.rows[0], items: items.rows, addresses: addresses.rows, timeline: events.rows } });
  });
};
