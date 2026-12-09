import type { FastifyPluginAsync } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { requirePermission } from '../access/guards.js';
import { ORDER_STATUSES, canTransitionOrder, transitionOrderStatus, type OrderStatus } from './state-machine.js';

type Options = { database: Pool | null };
const globalScope = () => ({ type: 'GLOBAL' as const });
const listSchema = z.object({
  status: z.enum(ORDER_STATUSES).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
const transitionSchema = z.strictObject({
  status: z.enum(ORDER_STATUSES),
  reason: z.string().trim().min(3).max(500),
});

async function resolveStaff(database: Pool, issuer: string, subject: string): Promise<string | null> {
  const result = await database.query<{ id: string }>(
    "SELECT id FROM public.app_users WHERE auth_issuer = $1 AND auth_subject = $2 AND user_type = 'STAFF' AND status = 'ACTIVE' LIMIT 1",
    [issuer, subject],
  );
  return result.rows[0]?.id ?? null;
}

export const adminOrderRoutes: FastifyPluginAsync<Options> = async (app, { database }) => {
  app.get('/', { preHandler: requirePermission(database, 'orders.read', globalScope) }, async (request, reply) => {
    if (!database) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Order queue is unavailable' } });
    const parsed = listSchema.safeParse(request.query);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid order filters' } });
    const result = await database.query(
      `SELECT o.id, o.order_number AS "orderNumber", o.order_status AS "orderStatus",
        o.payment_status AS "paymentStatus", o.fulfilment_status AS "fulfilmentStatus",
        o.grand_total_minor::text AS "grandTotalMinor", o.currency, o.created_at AS "createdAt",
        o.customer_id AS "customerId",
        (SELECT count(*)::int FROM public.order_items oi WHERE oi.order_id = o.id) AS "itemCount"
       FROM public.orders o
       WHERE ($1::text IS NULL OR o.order_status = $1)
       ORDER BY o.created_at DESC LIMIT $2`,
      [parsed.data.status ?? null, parsed.data.limit],
    );
    return reply.send({ data: result.rows });
  });

  app.get<{ Params: { orderId: string } }>('/:orderId',
    { preHandler: requirePermission(database, 'orders.read', globalScope) },
    async (request, reply) => {
      if (!database) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Order detail is unavailable' } });
      const orderId = z.string().uuid().safeParse(request.params.orderId);
      if (!orderId.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid order id' } });
      const order = await database.query(
        `SELECT id, order_number AS "orderNumber", customer_id AS "customerId",
          order_status AS "orderStatus", payment_status AS "paymentStatus",
          fulfilment_status AS "fulfilmentStatus", subtotal_minor::text AS "subtotalMinor",
          discount_minor::text AS "discountMinor", tax_minor::text AS "taxMinor",
          shipping_minor::text AS "shippingMinor", shipping_tax_minor::text AS "shippingTaxMinor",
          grand_total_minor::text AS "grandTotalMinor", prices_tax_inclusive AS "pricesTaxInclusive",
          shipping_tax_inclusive AS "shippingTaxInclusive", customer_note AS "customerNote",
          created_at AS "createdAt", updated_at AS "updatedAt"
         FROM public.orders WHERE id = $1`,
        [orderId.data],
      );
      if (!order.rows[0]) return reply.code(404).send({ error: { code: 'ORDER_NOT_FOUND', message: 'Order not found' } });
      const [items, addresses, payments, shipments, events] = await Promise.all([
        database.query('SELECT * FROM public.order_items WHERE order_id = $1 ORDER BY created_at', [orderId.data]),
        database.query('SELECT address_kind AS kind, address_snapshot AS address FROM public.order_address_snapshots WHERE order_id = $1', [orderId.data]),
        database.query(
          `SELECT provider, amount_minor::text AS "amountMinor", currency, status,
            created_at AS "createdAt", updated_at AS "updatedAt"
           FROM public.payment_transactions WHERE order_id = $1 ORDER BY created_at`,
          [orderId.data],
        ),
        database.query(
          `SELECT id, shipment_number AS "shipmentNumber", courier_code AS "courierCode",
            tracking_number AS "trackingNumber", status, shipped_at AS "shippedAt", delivered_at AS "deliveredAt"
           FROM public.shipments WHERE order_id = $1 ORDER BY created_at`,
          [orderId.data],
        ),
        database.query(
          `SELECT event_type AS type, from_status AS "fromStatus", to_status AS "toStatus",
            actor_id AS "actorId", note, created_at AS "createdAt"
           FROM public.order_events WHERE order_id = $1 ORDER BY created_at`,
          [orderId.data],
        ),
      ]);
      return reply.send({ data: { ...order.rows[0], items: items.rows, addresses: addresses.rows,
        payments: payments.rows, shipments: shipments.rows, timeline: events.rows } });
    });

  app.patch<{ Params: { orderId: string } }>('/:orderId/status',
    { preHandler: requirePermission(database, 'orders.manage', globalScope) },
    async (request, reply) => {
      if (!database || !request.identity) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Order management is unavailable' } });
      const orderId = z.string().uuid().safeParse(request.params.orderId);
      const parsed = transitionSchema.safeParse(request.body);
      if (!orderId.success || !parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid order status transition' } });
      const actorId = await resolveStaff(database, request.identity.issuer, request.identity.subject);
      if (!actorId) return reply.code(403).send({ error: { code: 'STAFF_NOT_PROVISIONED', message: 'Staff account is not provisioned' } });
      const client = await database.connect();
      try {
        await client.query('BEGIN');
        const current = await client.query<{ order_status: OrderStatus; payment_status: string }>(
          'SELECT order_status, payment_status FROM public.orders WHERE id = $1 FOR UPDATE',
          [orderId.data],
        );
        const row = current.rows[0];
        if (!row) { await client.query('ROLLBACK'); return reply.code(404).send({ error: { code: 'ORDER_NOT_FOUND', message: 'Order not found' } }); }
        if (!canTransitionOrder(row.order_status, parsed.data.status)) {
          await client.query('ROLLBACK');
          return reply.code(409).send({ error: { code: 'ORDER_TRANSITION_INVALID', message: `Order cannot move from ${row.order_status} to ${parsed.data.status}` } });
        }
        if (parsed.data.status === 'CONFIRMED' && row.payment_status !== 'CAPTURED') {
          await client.query('ROLLBACK');
          return reply.code(409).send({ error: { code: 'PAYMENT_NOT_CAPTURED', message: 'Only captured orders can be confirmed for fulfilment' } });
        }
        const changed = await transitionOrderStatus(client, orderId.data, parsed.data.status, {
          actorId, note: parsed.data.reason, metadata: { source: 'ADMIN_ORDER_API' },
        });
        await client.query(
          `INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, after_json, reason, correlation_id)
           VALUES ($1,'ORDER_STATUS_ADVANCED','ORDER',$2,$3::jsonb,$4,$5)`,
          [actorId, orderId.data, JSON.stringify({ from: changed.from, to: changed.to }), parsed.data.reason, request.id],
        );
        await client.query('COMMIT');
        return reply.send({ data: { orderId: changed.id, orderNumber: changed.orderNumber, orderStatus: changed.to } });
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        request.log.error({ err: error }, 'Admin order transition failed');
        return reply.code(500).send({ error: { code: 'ORDER_TRANSITION_FAILED', message: 'Could not update order status' } });
      } finally { client.release(); }
    });
};
