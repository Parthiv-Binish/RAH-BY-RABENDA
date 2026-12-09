import { randomBytes } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { requirePermission } from '../access/guards.js';
import { transitionOrderStatus, type OrderStatus } from '../orders/state-machine.js';

type Options = { database: Pool | null };
const globalScope = () => ({ type: 'GLOBAL' as const });
const shipmentStatuses = ['CREATED','PICKUP_SCHEDULED','PICKED_UP','IN_TRANSIT','OUT_FOR_DELIVERY','DELIVERED','DELIVERY_FAILED','RTO_INITIATED','RTO_RECEIVED','CANCELLED'] as const;
type ShipmentStatus = typeof shipmentStatuses[number];
const transitions: Record<ShipmentStatus, readonly ShipmentStatus[]> = {
  CREATED: ['PICKUP_SCHEDULED','CANCELLED'],
  PICKUP_SCHEDULED: ['PICKED_UP','CANCELLED'],
  PICKED_UP: ['IN_TRANSIT','DELIVERY_FAILED','RTO_INITIATED'],
  IN_TRANSIT: ['OUT_FOR_DELIVERY','DELIVERY_FAILED','RTO_INITIATED'],
  OUT_FOR_DELIVERY: ['DELIVERED','DELIVERY_FAILED','RTO_INITIATED'],
  DELIVERY_FAILED: ['OUT_FOR_DELIVERY','RTO_INITIATED'],
  RTO_INITIATED: ['RTO_RECEIVED'],
  RTO_RECEIVED: [],
  DELIVERED: [],
  CANCELLED: [],
};
const createSchema = z.strictObject({
  courierCode: z.string().trim().min(2).max(40).regex(/^[A-Za-z0-9_-]+$/),
  trackingNumber: z.string().trim().min(3).max(120).optional(),
  providerShipmentId: z.string().trim().min(1).max(120).optional(),
});
const updateSchema = z.strictObject({
  status: z.enum(shipmentStatuses),
  location: z.string().trim().max(160).optional(),
  description: z.string().trim().max(500).optional(),
});

async function resolveStaff(database: Pool, issuer: string, subject: string): Promise<string | null> {
  const result = await database.query<{ id: string }>(
    "SELECT id FROM public.app_users WHERE auth_issuer = $1 AND auth_subject = $2 AND user_type = 'STAFF' AND status = 'ACTIVE' LIMIT 1",
    [issuer, subject],
  );
  return result.rows[0]?.id ?? null;
}

function orderStatusForShipment(status: ShipmentStatus): OrderStatus | null {
  if (status === 'PICKED_UP') return 'SHIPPED';
  if (status === 'OUT_FOR_DELIVERY') return 'OUT_FOR_DELIVERY';
  if (status === 'DELIVERED') return 'DELIVERED';
  if (status === 'DELIVERY_FAILED') return 'DELIVERY_FAILED';
  if (status === 'RTO_INITIATED') return 'RTO_INITIATED';
  if (status === 'RTO_RECEIVED') return 'RTO_RECEIVED';
  return null;
}

export const shipmentAdminRoutes: FastifyPluginAsync<Options> = async (app, { database }) => {
  app.get('/', { preHandler: requirePermission(database, 'orders.shipment.read', globalScope) }, async (_request, reply) => {
    if (!database) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Shipment list is unavailable' } });
    const result = await database.query(
      `SELECT s.id, s.shipment_number AS "shipmentNumber", s.order_id AS "orderId",
        o.order_number AS "orderNumber", s.courier_code AS "courierCode",
        s.tracking_number AS "trackingNumber", s.status, s.shipped_at AS "shippedAt",
        s.delivered_at AS "deliveredAt", s.created_at AS "createdAt"
       FROM public.shipments s JOIN public.orders o ON o.id = s.order_id
       ORDER BY s.created_at DESC LIMIT 100`,
    );
    return reply.send({ data: result.rows });
  });

  app.post<{ Params: { orderId: string } }>('/:orderId',
    { preHandler: requirePermission(database, 'orders.shipment.manage', globalScope) },
    async (request, reply) => {
      if (!database || !request.identity) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Shipment creation is unavailable' } });
      const orderId = z.string().uuid().safeParse(request.params.orderId);
      const parsed = createSchema.safeParse(request.body);
      if (!orderId.success || !parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid shipment details' } });
      const actorId = await resolveStaff(database, request.identity.issuer, request.identity.subject);
      if (!actorId) return reply.code(403).send({ error: { code: 'STAFF_NOT_PROVISIONED', message: 'Staff account is not provisioned' } });
      const client = await database.connect();
      try {
        await client.query('BEGIN');
        const order = await client.query<{ id: string; order_number: string; order_status: OrderStatus; payment_status: string }>(
          'SELECT id, order_number, order_status, payment_status FROM public.orders WHERE id = $1 FOR UPDATE',
          [orderId.data],
        );
        const row = order.rows[0];
        if (!row) { await client.query('ROLLBACK'); return reply.code(404).send({ error: { code: 'ORDER_NOT_FOUND', message: 'Order not found' } }); }
        if (row.order_status !== 'PACKED' || row.payment_status !== 'CAPTURED') {
          await client.query('ROLLBACK');
          return reply.code(409).send({ error: { code: 'ORDER_NOT_READY_TO_SHIP', message: 'Only packed, paid orders can be shipped in this workflow' } });
        }
        const items = await client.query<{ id: string; quantity: number }>(
          'SELECT id, quantity FROM public.order_items WHERE order_id = $1 ORDER BY id',
          [row.id],
        );
        if (!items.rows.length) throw new Error('Order has no items');
        const shipmentNumber = `SHP${new Date().toISOString().slice(0,10).replace(/-/g,'')}${randomBytes(4).toString('hex').toUpperCase()}`;
        const created = await client.query<{ id: string; shipment_number: string }>(
          `INSERT INTO public.shipments (shipment_number, order_id, courier_code, provider_shipment_id, tracking_number)
           VALUES ($1,$2,$3,$4,$5) RETURNING id, shipment_number`,
          [shipmentNumber, row.id, parsed.data.courierCode.toUpperCase(), parsed.data.providerShipmentId ?? null, parsed.data.trackingNumber ?? null],
        );
        const shipment = created.rows[0];
        if (!shipment) throw new Error('Shipment insert returned no row');
        for (const item of items.rows) {
          await client.query(
            'INSERT INTO public.shipment_items (shipment_id, order_item_id, quantity) VALUES ($1,$2,$3)',
            [shipment.id, item.id, item.quantity],
          );
        }
        await client.query(
          `INSERT INTO public.shipment_events (shipment_id, event_type, event_time, description)
           VALUES ($1,'CREATED',now(),'Shipment record created by warehouse staff')`,
          [shipment.id],
        );
        await client.query(
          `INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, after_json, reason, correlation_id)
           VALUES ($1,'SHIPMENT_CREATED','SHIPMENT',$2,$3::jsonb,'Warehouse shipment record created',$4)`,
          [actorId, shipment.id, JSON.stringify({ orderId: row.id, courierCode: parsed.data.courierCode.toUpperCase(), hasTrackingNumber: Boolean(parsed.data.trackingNumber) }), request.id],
        );
        await client.query('COMMIT');
        return reply.code(201).send({ data: { shipmentId: shipment.id, shipmentNumber: shipment.shipment_number, status: 'CREATED' } });
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        if ((error as { code?: string }).code === '23505') return reply.code(409).send({ error: { code: 'SHIPMENT_ALREADY_EXISTS', message: 'A shipment already exists for this order' } });
        request.log.error({ err: error }, 'Shipment creation failed');
        return reply.code(500).send({ error: { code: 'SHIPMENT_CREATE_FAILED', message: 'Could not create shipment' } });
      } finally { client.release(); }
    });

  app.patch<{ Params: { shipmentId: string } }>('/:shipmentId/status',
    { preHandler: requirePermission(database, 'orders.shipment.manage', globalScope) },
    async (request, reply) => {
      if (!database || !request.identity) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Shipment update is unavailable' } });
      const shipmentId = z.string().uuid().safeParse(request.params.shipmentId);
      const parsed = updateSchema.safeParse(request.body);
      if (!shipmentId.success || !parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid shipment status update' } });
      const actorId = await resolveStaff(database, request.identity.issuer, request.identity.subject);
      if (!actorId) return reply.code(403).send({ error: { code: 'STAFF_NOT_PROVISIONED', message: 'Staff account is not provisioned' } });
      const client = await database.connect();
      try {
        await client.query('BEGIN');
        const result = await client.query<{
          id: string; order_id: string; status: ShipmentStatus; order_status: OrderStatus;
        }>(
          `SELECT s.id, s.order_id, s.status, o.order_status
           FROM public.shipments s JOIN public.orders o ON o.id = s.order_id
           WHERE s.id = $1 FOR UPDATE OF s, o`,
          [shipmentId.data],
        );
        const shipment = result.rows[0];
        if (!shipment) { await client.query('ROLLBACK'); return reply.code(404).send({ error: { code: 'SHIPMENT_NOT_FOUND', message: 'Shipment not found' } }); }
        if (!transitions[shipment.status].includes(parsed.data.status)) {
          await client.query('ROLLBACK');
          return reply.code(409).send({ error: { code: 'SHIPMENT_TRANSITION_INVALID', message: `Shipment cannot move from ${shipment.status} to ${parsed.data.status}` } });
        }
        await client.query(
          `UPDATE public.shipments SET status = $1,
            shipped_at = CASE WHEN $1 = 'PICKED_UP' THEN COALESCE(shipped_at, now()) ELSE shipped_at END,
            delivered_at = CASE WHEN $1 = 'DELIVERED' THEN now() ELSE delivered_at END,
            updated_at = now() WHERE id = $2`,
          [parsed.data.status, shipment.id],
        );
        await client.query(
          `INSERT INTO public.shipment_events (shipment_id, event_type, event_time, location, description)
           VALUES ($1,$2,now(),$3,$4)`,
          [shipment.id, parsed.data.status, parsed.data.location ?? null, parsed.data.description ?? null],
        );
        const nextOrderStatus = orderStatusForShipment(parsed.data.status);
        if (nextOrderStatus && shipment.order_status !== nextOrderStatus) {
          const metadata = { shipmentId: shipment.id, shipmentStatus: parsed.data.status, location: parsed.data.location ?? null };
          const note = parsed.data.description ?? `Shipment status updated to ${parsed.data.status}`;
          if (shipment.order_status === 'DELIVERY_FAILED' && nextOrderStatus === 'OUT_FOR_DELIVERY') {
            await transitionOrderStatus(client, shipment.order_id, 'SHIPPED', { actorId, note: 'Delivery retry dispatched', metadata });
          }
          await transitionOrderStatus(client, shipment.order_id, nextOrderStatus, { actorId, note, metadata });
        }
        await client.query(
          `INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, after_json, reason, correlation_id)
           VALUES ($1,'SHIPMENT_STATUS_UPDATED','SHIPMENT',$2,$3::jsonb,'Shipment tracking updated',$4)`,
          [actorId, shipment.id, JSON.stringify({ status: parsed.data.status, location: parsed.data.location ?? null }), request.id],
        );
        await client.query('COMMIT');
        return reply.send({ data: { shipmentId: shipment.id, status: parsed.data.status, orderStatus: nextOrderStatus ?? shipment.order_status } });
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        request.log.error({ err: error }, 'Shipment status update failed');
        return reply.code(409).send({ error: { code: 'SHIPMENT_UPDATE_FAILED', message: 'Could not update shipment status' } });
      } finally { client.release(); }
    });
};
