import { randomBytes } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { requireIdentity } from '../identity/oidc.js';
import { claimIdempotency, completeIdempotency, IdempotencyConflictError } from '../checkout/idempotency.js';
import { canTransitionOrder, transitionOrderStatus, type OrderStatus } from './state-machine.js';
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

  app.post<{ Params: { orderId: string } }>('/:orderId/returns', async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'RETURNS_UNAVAILABLE', message: 'Returns are unavailable' } });
    const orderId = z.string().uuid().safeParse(request.params.orderId);
    const bodySchema = z.strictObject({
      reason: z.enum(['DAMAGED','DEFECTIVE','WRONG_ITEM','NOT_AS_DESCRIBED','SIZE_OR_FIT','OTHER']),
      note: z.string().trim().max(500).optional(),
      items: z.array(z.strictObject({ orderItemId: z.string().uuid(), quantity: z.number().int().min(1).max(10) }))
        .min(1).max(20).refine((items) => new Set(items.map((item) => item.orderItemId)).size === items.length),
    });
    const parsed = bodySchema.safeParse(request.body);
    if (!orderId.success || !parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid return request' } });
    const header = request.headers['idempotency-key'];
    const idempotencyKey = Array.isArray(header) ? header[0] : header;
    if (!idempotencyKey || !/^[A-Za-z0-9._:-]{8,128}$/.test(idempotencyKey)) return reply.code(400).send({ error: { code: 'IDEMPOTENCY_KEY_REQUIRED', message: 'A valid Idempotency-Key header is required' } });
    const customerId = await resolveCustomer(database, request.identity.issuer, request.identity.subject);
    if (!customerId) return reply.code(403).send({ error: { code: 'CUSTOMER_NOT_PROVISIONED', message: 'Customer account is not provisioned' } });
    const client = await database.connect();
    try {
      await client.query('BEGIN');
      const idempotency = await claimIdempotency(client, `orders:return:${customerId}:${orderId.data}`, idempotencyKey, parsed.data);
      if (idempotency.replay) {
        await client.query('COMMIT');
        return reply.code(idempotency.status).send(idempotency.body);
      }
      const orderResult = await client.query<{ id: string; order_number: string; order_status: string; payment_status: string }>(
        'SELECT id, order_number, order_status, payment_status FROM public.orders WHERE id = $1 AND customer_id = $2 FOR UPDATE',
        [orderId.data, customerId],
      );
      const order = orderResult.rows[0];
      if (!order) { await client.query('ROLLBACK'); return reply.code(404).send({ error: { code: 'ORDER_NOT_FOUND', message: 'Order not found' } }); }
      if (order.order_status !== 'DELIVERED' || !['CAPTURED','PARTIALLY_REFUNDED'].includes(order.payment_status)) {
        await client.query('ROLLBACK');
        return reply.code(409).send({ error: { code: 'ORDER_NOT_RETURNABLE', message: 'Only delivered and paid orders can be submitted for return' } });
      }
      const requestedIds = parsed.data.items.map((item) => item.orderItemId);
      const orderItems = await client.query<{ id: string; quantity: number }>(
        'SELECT id, quantity FROM public.order_items WHERE order_id = $1 AND id = ANY($2::uuid[]) ORDER BY id FOR UPDATE',
        [order.id, requestedIds],
      );
      if (orderItems.rows.length !== requestedIds.length) {
        await client.query('ROLLBACK');
        return reply.code(422).send({ error: { code: 'RETURN_ITEM_INVALID', message: 'One or more items do not belong to this order' } });
      }
      const existing = await client.query<{ order_item_id: string; returned_quantity: string }>(
        `SELECT ri.order_item_id, SUM(ri.quantity)::text AS returned_quantity
         FROM public.return_items ri JOIN public.return_requests rr ON rr.id = ri.return_request_id
         WHERE rr.order_id = $1 AND rr.status NOT IN ('REJECTED','CANCELLED')
           AND ri.order_item_id = ANY($2::uuid[])
         GROUP BY ri.order_item_id`,
        [order.id, requestedIds],
      );
      const alreadyReturned = new Map(existing.rows.map((row) => [row.order_item_id, Number(row.returned_quantity)]));
      const quantityById = new Map(orderItems.rows.map((row) => [row.id, row.quantity]));
      for (const item of parsed.data.items) {
        const remaining = (quantityById.get(item.orderItemId) ?? 0) - (alreadyReturned.get(item.orderItemId) ?? 0);
        if (item.quantity > remaining) {
          await client.query('ROLLBACK');
          return reply.code(422).send({ error: { code: 'RETURN_QUANTITY_EXCEEDED', message: 'Requested return quantity exceeds the unreturned quantity' } });
        }
      }
      const returnNumber = `RET${new Date().toISOString().slice(0,10).replace(/-/g,'')}${randomBytes(4).toString('hex').toUpperCase()}`;
      const created = await client.query<{ id: string }>(
        `INSERT INTO public.return_requests (return_number, order_id, customer_id, reason_code, customer_note)
         VALUES ($1,$2,$3,$4,$5) RETURNING id`,
        [returnNumber, order.id, customerId, parsed.data.reason, parsed.data.note ?? null],
      );
      const returnRequest = created.rows[0];
      if (!returnRequest) throw new Error('Return request insert returned no row');
      for (const item of parsed.data.items) {
        await client.query(
          'INSERT INTO public.return_items (return_request_id, order_item_id, quantity) VALUES ($1,$2,$3)',
          [returnRequest.id, item.orderItemId, item.quantity],
        );
      }
      await client.query(
        `INSERT INTO public.order_events (order_id, event_type, actor_id, note, metadata)
         VALUES ($1,'RETURN_REQUESTED',$2,'Customer requested a return',$3::jsonb)`,
        [order.id, customerId, JSON.stringify({ returnRequestId: returnRequest.id, reasonCode: parsed.data.reason, itemCount: parsed.data.items.length })],
      );
      const responseBody = { data: { returnRequestId: returnRequest.id, returnNumber, status: 'REQUESTED' } };
      await completeIdempotency(client, idempotency.recordId, 201, responseBody);
      await client.query('COMMIT');
      return reply.code(201).send(responseBody);
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      if (error instanceof IdempotencyConflictError) return reply.code(409).send({ error: { code: 'IDEMPOTENCY_CONFLICT', message: error.message } });
      if ((error as { code?: string }).code === '23505') return reply.code(409).send({ error: { code: 'RETURN_REQUEST_CONFLICT', message: 'A conflicting return request already exists' } });
      request.log.error({ err: error }, 'Customer return request failed');
      return reply.code(500).send({ error: { code: 'RETURN_REQUEST_FAILED', message: 'Could not submit return request' } });
    } finally { client.release(); }
  });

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
      grand_total_minor: string; currency: string; created_at: Date; shipmentStatus: string | null; trackingNumber: string | null;
    }>(
      `SELECT o.id, o.order_number, o.order_status, o.payment_status,
        o.grand_total_minor::text, 'INR'::text AS currency, o.created_at,
        (SELECT s.status FROM public.shipments s WHERE s.order_id = o.id ORDER BY s.created_at DESC LIMIT 1) AS "shipmentStatus",
        (SELECT s.tracking_number FROM public.shipments s WHERE s.order_id = o.id ORDER BY s.created_at DESC LIMIT 1) AS "trackingNumber"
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
      currency: row.currency, createdAt: row.created_at, shipmentStatus: row.shipmentStatus, trackingNumber: row.trackingNumber,
    })), nextCursor: hasMore && last ? encodeOrderCursor({ createdAt: last.created_at, id: last.id }) : null });
  });

  app.post<{ Params: { orderId: string } }>('/:orderId/cancel-request', async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'ORDERS_UNAVAILABLE', message: 'Order cancellation is unavailable' } });
    const orderId = z.string().uuid().safeParse(request.params.orderId);
    const bodySchema = z.strictObject({
      reason: z.enum(['CHANGE_OF_MIND','WRONG_ITEM','DUPLICATE_ORDER','DELIVERY_TIMELINE','OTHER']),
      note: z.string().trim().max(500).optional(),
    });
    const parsed = bodySchema.safeParse(request.body);
    if (!orderId.success || !parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid cancellation request' } });
    const header = request.headers['idempotency-key'];
    const idempotencyKey = Array.isArray(header) ? header[0] : header;
    if (!idempotencyKey || !/^[A-Za-z0-9._:-]{8,128}$/.test(idempotencyKey)) return reply.code(400).send({ error: { code: 'IDEMPOTENCY_KEY_REQUIRED', message: 'A valid Idempotency-Key header is required' } });
    const customerId = await resolveCustomer(database, request.identity.issuer, request.identity.subject);
    if (!customerId) return reply.code(403).send({ error: { code: 'CUSTOMER_NOT_PROVISIONED', message: 'Customer account is not provisioned' } });
    const client = await database.connect();
    try {
      await client.query('BEGIN');
      const idempotency = await claimIdempotency(client, `orders:cancel:${customerId}:${orderId.data}`, idempotencyKey, parsed.data);
      if (idempotency.replay) {
        await client.query('COMMIT');
        return reply.code(idempotency.status).send(idempotency.body);
      }
      const orderResult = await client.query<{ id: string; order_number: string; order_status: OrderStatus; payment_status: string }>(
        'SELECT id, order_number, order_status, payment_status FROM public.orders WHERE id = $1 AND customer_id = $2 FOR UPDATE',
        [orderId.data, customerId],
      );
      const order = orderResult.rows[0];
      if (!order) {
        await client.query('ROLLBACK');
        return reply.code(404).send({ error: { code: 'ORDER_NOT_FOUND', message: 'Order not found' } });
      }
      const existing = await client.query<{ id: string; status: string }>(
        "SELECT id, status FROM public.order_cancellation_requests WHERE order_id = $1 AND status IN ('REQUESTED','APPROVED') LIMIT 1",
        [order.id],
      );
      if (existing.rows[0]) {
        await client.query('ROLLBACK');
        return reply.code(409).send({ error: { code: 'CANCELLATION_ALREADY_REQUESTED', message: 'A cancellation request is already under review' } });
      }
      if (!canTransitionOrder(order.order_status, 'CANCEL_REQUESTED')) {
        await client.query('ROLLBACK');
        return reply.code(409).send({ error: { code: 'ORDER_NOT_CANCELLABLE', message: 'This order can no longer be cancelled online' } });
      }
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO public.order_cancellation_requests (order_id, customer_id, reason_code, customer_note)
         VALUES ($1,$2,$3,$4) RETURNING id`,
        [order.id, customerId, parsed.data.reason, parsed.data.note ?? null],
      );
      const cancellation = inserted.rows[0];
      if (!cancellation) throw new Error('Cancellation request insert returned no row');
      await transitionOrderStatus(client, order.id, 'CANCEL_REQUESTED', {
        actorId: customerId, note: 'Customer requested order cancellation',
        metadata: { cancellationRequestId: cancellation.id, reasonCode: parsed.data.reason },
      });
      const responseBody = { data: {
        cancellationRequestId: cancellation.id, orderId: order.id, orderNumber: order.order_number,
        status: 'REQUESTED', paymentStatus: order.payment_status,
        message: order.payment_status === 'CAPTURED'
          ? 'Your request is under review. Any refund requires a separate approval and payment-provider confirmation.'
          : 'Your request is under review. Stock and payment changes will be handled by the cancellation workflow.',
      } };
      await completeIdempotency(client, idempotency.recordId, 201, responseBody);
      await client.query('COMMIT');
      return reply.code(201).send(responseBody);
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      if (error instanceof IdempotencyConflictError) return reply.code(409).send({ error: { code: 'IDEMPOTENCY_CONFLICT', message: error.message } });
      if ((error as { code?: string }).code === '23505') return reply.code(409).send({ error: { code: 'CANCELLATION_ALREADY_REQUESTED', message: 'A cancellation request is already under review' } });
      request.log.error({ err: error }, 'Customer cancellation request failed');
      return reply.code(500).send({ error: { code: 'CANCELLATION_REQUEST_FAILED', message: 'Could not submit cancellation request' } });
    } finally { client.release(); }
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
    const [items, addresses, shipments, timeline, payments, returns, cancellation] = await Promise.all([
      database.query(
        `SELECT id, sku_snapshot AS sku, product_name_snapshot AS "productName",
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
        `SELECT s.id, s.shipment_number AS "shipmentNumber", s.courier_code AS "courierCode",
          s.tracking_number AS "trackingNumber", s.status, s.shipped_at AS "shippedAt",
          s.delivered_at AS "deliveredAt",
          COALESCE((SELECT jsonb_agg(jsonb_build_object('eventType', se.event_type, 'eventTime', se.event_time,
            'location', se.location, 'description', se.description) ORDER BY se.event_time)
            FROM public.shipment_events se WHERE se.shipment_id = s.id), '[]'::jsonb) AS events
         FROM public.shipments s WHERE s.order_id = $1 ORDER BY s.created_at`,
        [orderId.data],
      ),
      database.query(
        `SELECT event_type AS type, from_status AS "fromStatus", to_status AS "toStatus", created_at AS "createdAt"
         FROM public.order_events
         WHERE order_id = $1 AND event_type IN (
           'ORDER_PLACED','ORDER_STATUS_CHANGED','PAYMENT_AUTHORIZED','PAYMENT_CAPTURED',
           'PAYMENT_RETRY_INITIATED','PAYMENT_FAILED','SHIPMENT_DISPATCHED','DELIVERY_ATTEMPT_FAILED','ORDER_DELIVERED',
           'ORDER_CANCELLED','RETURN_REQUESTED','REFUND_SUCCEEDED','REFUND_FAILED'
         )
         ORDER BY created_at`,
        [orderId.data],
      ),
      database.query(
        `SELECT provider, amount_minor::text AS "amountMinor", currency, status,
          created_at AS "createdAt", updated_at AS "updatedAt"
         FROM public.payment_transactions WHERE order_id = $1
         ORDER BY created_at`,
        [orderId.data],
      ),
      database.query(
        `SELECT rr.return_number AS "returnNumber", rr.status, rr.reason_code AS "reasonCode",
          rr.requested_at AS "requestedAt", rr.resolved_at AS "resolvedAt",
          COALESCE((SELECT jsonb_agg(jsonb_build_object('orderItemId', ri.order_item_id, 'quantity', ri.quantity)
            ORDER BY ri.order_item_id) FROM public.return_items ri WHERE ri.return_request_id = rr.id), '[]'::jsonb) AS items
         FROM public.return_requests rr WHERE rr.order_id = $1
         ORDER BY rr.requested_at DESC`,
        [orderId.data],
      ),
      database.query(
        `SELECT status, reason_code AS "reasonCode", requested_at AS "requestedAt",
          completed_at AS "completedAt"
         FROM public.order_cancellation_requests WHERE order_id = $1
         ORDER BY requested_at DESC LIMIT 1`,
        [orderId.data],
      ),
    ]);
    return reply.send({ data: { ...order.rows[0], items: items.rows, addresses: addresses.rows,
      timeline: timeline.rows, shipments: shipments.rows, payments: payments.rows,
      returns: returns.rows, cancellation: cancellation.rows[0] ?? null } });
  });
};
