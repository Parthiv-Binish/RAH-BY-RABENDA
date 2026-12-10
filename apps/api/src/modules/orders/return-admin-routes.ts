import type { FastifyPluginAsync } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { requirePermission } from '../access/guards.js';
import { hashIdempotencyRequest } from '../checkout/idempotency.js';
import { restockReturnItem } from '../inventory/reservations.js';

type Options = { database: Pool | null };
const globalScope = () => ({ type: 'GLOBAL' as const });
const decisionSchema = z.strictObject({ decision: z.enum(['APPROVE','REJECT']), note: z.string().trim().min(3).max(500) });
const inspectionSchema = z.strictObject({
  items: z.array(z.strictObject({
    returnItemId: z.string().uuid(),
    result: z.enum(['PASS','FAIL','CONDITIONAL']),
    disposition: z.enum(['RESTOCK','QUARANTINE','REPAIR','WRITE_OFF']),
    conditionNotes: z.string().trim().max(500).optional(),
  })).min(1).max(20).refine((items) => new Set(items.map((item) => item.returnItemId)).size === items.length),
});

async function resolveStaff(database: Pool, issuer: string, subject: string): Promise<string | null> {
  const result = await database.query<{ id: string }>(
    "SELECT id FROM public.app_users WHERE auth_issuer = $1 AND auth_subject = $2 AND user_type = 'STAFF' AND status = 'ACTIVE' LIMIT 1",
    [issuer, subject],
  );
  return result.rows[0]?.id ?? null;
}

export const returnAdminRoutes: FastifyPluginAsync<Options> = async (app, { database }) => {
  app.get('/', { preHandler: requirePermission(database, 'orders.return.read', globalScope) }, async (_request, reply) => {
    if (!database) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Return queue is unavailable' } });
    const result = await database.query(
      `SELECT rr.id AS "returnRequestId", rr.return_number AS "returnNumber",
        rr.order_id AS "orderId", o.order_number AS "orderNumber",
        rr.customer_id AS "customerId", rr.reason_code AS reason, rr.customer_note AS "customerNote",
        rr.status, rr.requested_at AS "requestedAt",
        (SELECT count(*)::int FROM public.return_items ri WHERE ri.return_request_id = rr.id) AS "itemCount"
       FROM public.return_requests rr JOIN public.orders o ON o.id = rr.order_id
       WHERE rr.status NOT IN ('COMPLETED','REJECTED','CANCELLED')
       ORDER BY rr.requested_at ASC LIMIT 100`,
    );
    return reply.send({ data: result.rows });
  });

  app.get<{ Params: { returnRequestId: string } }>('/:returnRequestId',
    { preHandler: requirePermission(database, 'orders.return.read', globalScope) },
    async (request, reply) => {
      if (!database) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Return detail is unavailable' } });
      const id = z.string().uuid().safeParse(request.params.returnRequestId);
      if (!id.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid return request id' } });
      const header = await database.query(
        `SELECT rr.id AS "returnRequestId", rr.return_number AS "returnNumber", rr.order_id AS "orderId",
          o.order_number AS "orderNumber", rr.customer_id AS "customerId", rr.reason_code AS reason,
          rr.customer_note AS "customerNote", rr.status, rr.requested_at AS "requestedAt",
          rr.resolved_at AS "resolvedAt"
         FROM public.return_requests rr JOIN public.orders o ON o.id = rr.order_id WHERE rr.id = $1`,
        [id.data],
      );
      if (!header.rows[0]) return reply.code(404).send({ error: { code: 'RETURN_NOT_FOUND', message: 'Return request not found' } });
      const items = await database.query(
        `SELECT ri.id AS "returnItemId", ri.order_item_id AS "orderItemId", ri.quantity,
          ri.disposition, oi.sku_snapshot AS sku, oi.product_name_snapshot AS "productName",
          oi.variant_snapshot AS "variantSnapshot"
         FROM public.return_items ri JOIN public.order_items oi ON oi.id = ri.order_item_id
         WHERE ri.return_request_id = $1 ORDER BY ri.id`,
        [id.data],
      );
      return reply.send({ data: { ...header.rows[0], items: items.rows } });
    });

  app.post<{ Params: { returnRequestId: string } }>('/:returnRequestId/decision',
    { preHandler: requirePermission(database, 'orders.return.manage', globalScope) },
    async (request, reply) => {
      if (!database || !request.identity) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Return review is unavailable' } });
      const returnId = z.string().uuid().safeParse(request.params.returnRequestId);
      const parsed = decisionSchema.safeParse(request.body);
      if (!returnId.success || !parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid return decision' } });
      const actorId = await resolveStaff(database, request.identity.issuer, request.identity.subject);
      if (!actorId) return reply.code(403).send({ error: { code: 'STAFF_NOT_PROVISIONED', message: 'Staff account is not provisioned' } });
      const client = await database.connect();
      try {
        await client.query('BEGIN');
        const result = await client.query<{ id: string; order_id: string; status: string; return_number: string }>(
          'SELECT id, order_id, status, return_number FROM public.return_requests WHERE id = $1 FOR UPDATE',
          [returnId.data],
        );
        const row = result.rows[0];
        if (!row) { await client.query('ROLLBACK'); return reply.code(404).send({ error: { code: 'RETURN_NOT_FOUND', message: 'Return request not found' } }); }
        if (row.status !== 'REQUESTED') { await client.query('ROLLBACK'); return reply.code(409).send({ error: { code: 'RETURN_NOT_REQUESTED', message: 'Return request is no longer awaiting review' } }); }
        const nextStatus = parsed.data.decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';
        await client.query(
          `UPDATE public.return_requests SET status = $1, approved_by = CASE WHEN $1 = 'APPROVED' THEN $2 ELSE approved_by END,
            resolved_at = CASE WHEN $1 = 'REJECTED' THEN now() ELSE NULL END, updated_at = now()
           WHERE id = $3`,
          [nextStatus, actorId, row.id],
        );
        await client.query(
          `INSERT INTO public.order_events (order_id, event_type, actor_id, note, metadata)
           VALUES ($1,$2,$3,$4,$5::jsonb)`,
          [row.order_id, parsed.data.decision === 'APPROVE' ? 'RETURN_APPROVED' : 'RETURN_REJECTED',
            actorId, parsed.data.note, JSON.stringify({ returnRequestId: row.id, returnNumber: row.return_number })],
        );
        await client.query(
          `INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, after_json, reason, correlation_id)
           VALUES ($1,$2,'RETURN_REQUEST',$3,$4::jsonb,$5,$6)`,
          [actorId, parsed.data.decision === 'APPROVE' ? 'RETURN_APPROVED' : 'RETURN_REJECTED',
            row.id, JSON.stringify({ orderId: row.order_id, status: nextStatus }), parsed.data.note, request.id],
        );
        await client.query('COMMIT');
        return reply.send({ data: { returnRequestId: row.id, status: nextStatus } });
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        request.log.error({ err: error }, 'Return decision failed');
        return reply.code(500).send({ error: { code: 'RETURN_DECISION_FAILED', message: 'Could not process return decision' } });
      } finally { client.release(); }
    });

  app.post<{ Params: { returnRequestId: string } }>('/:returnRequestId/receive',
    { preHandler: requirePermission(database, 'orders.return.manage', globalScope) },
    async (request, reply) => {
      if (!database || !request.identity) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Return receipt is unavailable' } });
      const returnId = z.string().uuid().safeParse(request.params.returnRequestId);
      if (!returnId.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid return request id' } });
      const actorId = await resolveStaff(database, request.identity.issuer, request.identity.subject);
      if (!actorId) return reply.code(403).send({ error: { code: 'STAFF_NOT_PROVISIONED', message: 'Staff account is not provisioned' } });
      const result = await database.query<{ id: string; order_id: string }>(
        `UPDATE public.return_requests SET status = 'RECEIVED', updated_at = now()
         WHERE id = $1 AND status = 'APPROVED' RETURNING id, order_id`,
        [returnId.data],
      );
      if (!result.rows[0]) return reply.code(409).send({ error: { code: 'RETURN_NOT_APPROVED', message: 'Only approved returns can be marked received' } });
      await database.query(
        `INSERT INTO public.order_events (order_id, event_type, actor_id, note, metadata)
         VALUES ($1,'RETURN_RECEIVED',$2,'Return package received by warehouse',$3::jsonb)`,
        [result.rows[0].order_id, actorId, JSON.stringify({ returnRequestId: result.rows[0].id })],
      );
      return reply.send({ data: { returnRequestId: result.rows[0].id, status: 'RECEIVED' } });
    });

  app.post<{ Params: { returnRequestId: string } }>('/:returnRequestId/inspect',
    { preHandler: requirePermission(database, 'orders.return.manage', globalScope) },
    async (request, reply) => {
      if (!database || !request.identity) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Return inspection is unavailable' } });
      const returnId = z.string().uuid().safeParse(request.params.returnRequestId);
      const parsed = inspectionSchema.safeParse(request.body);
      if (!returnId.success || !parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid return inspection' } });
      for (const item of parsed.data.items) {
        if ((item.result === 'FAIL' && item.disposition !== 'WRITE_OFF')
          || (item.result === 'PASS' && item.disposition === 'WRITE_OFF')
          || (item.result === 'CONDITIONAL' && !['QUARANTINE','REPAIR'].includes(item.disposition))) {
          return reply.code(422).send({ error: { code: 'INSPECTION_DISPOSITION_INVALID', message: 'Inspection result and stock disposition are inconsistent' } });
        }
      }
      const actorId = await resolveStaff(database, request.identity.issuer, request.identity.subject);
      if (!actorId) return reply.code(403).send({ error: { code: 'STAFF_NOT_PROVISIONED', message: 'Staff account is not provisioned' } });
      const client = await database.connect();
      try {
        await client.query('BEGIN');
        const header = await client.query<{ id: string; order_id: string; status: string; return_number: string; customer_id: string }>(
          'SELECT id, order_id, status, return_number, customer_id FROM public.return_requests WHERE id = $1 FOR UPDATE',
          [returnId.data],
        );
        const row = header.rows[0];
        if (!row || row.status !== 'RECEIVED') {
          await client.query('ROLLBACK');
          return reply.code(409).send({ error: { code: 'RETURN_NOT_RECEIVED', message: 'Only received returns can be inspected' } });
        }
        const returnItems = await client.query<{
          id: string; order_item_id: string; quantity: number; order_quantity: number; line_total_minor: string;
        }>(
          `SELECT ri.id, ri.order_item_id, ri.quantity, oi.quantity AS order_quantity, oi.line_total_minor::text
           FROM public.return_items ri JOIN public.order_items oi ON oi.id = ri.order_item_id
           WHERE ri.return_request_id = $1 ORDER BY ri.id FOR UPDATE OF ri`,
          [row.id],
        );
        if (returnItems.rows.length !== parsed.data.items.length
          || returnItems.rows.some((item) => !parsed.data.items.some((inspection) => inspection.returnItemId === item.id))) {
          await client.query('ROLLBACK');
          return reply.code(422).send({ error: { code: 'INSPECTION_ITEMS_MISMATCH', message: 'Inspection must include every return item exactly once' } });
        }
        let refundMinor = 0n;
        for (const inspection of parsed.data.items) {
          const item = returnItems.rows.find((candidate) => candidate.id === inspection.returnItemId);
          if (!item) throw new Error('Return item disappeared during inspection');
          await client.query(
            'UPDATE public.return_items SET disposition = $1 WHERE id = $2',
            [inspection.disposition, item.id],
          );
          await client.query(
            `INSERT INTO public.return_inspections (return_item_id, inspector_id, result, condition_notes)
             VALUES ($1,$2,$3,$4)`,
            [item.id, actorId, inspection.result, inspection.conditionNotes ?? null],
          );
          await restockReturnItem(client, item.id, actorId);
          if (inspection.result === 'PASS') {
            const lineTotal = BigInt(item.line_total_minor);
            const numerator = lineTotal * BigInt(item.quantity);
            const denominator = BigInt(item.order_quantity);
            refundMinor += (numerator + denominator / 2n) / denominator;
          }
        }
        if (refundMinor > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('Return refund exceeds supported amount');
        let refundRequestId: string | null = null;
        let nextStatus: string = 'COMPLETED';
        if (refundMinor > 0n) {
          const payment = await client.query<{ id: string; status: string; provider: string; provider_refund_id: string | null }>(
            `SELECT pt.id, pt.status, pt.provider, pt.provider_refund_id
             FROM public.payment_transactions pt
             WHERE pt.order_id = $1 ORDER BY pt.created_at DESC LIMIT 1 FOR UPDATE`,
            [row.order_id],
          );
          const paymentRow = payment.rows[0];
          if (paymentRow?.provider === 'RAZORPAY' && ['CAPTURED','PARTIALLY_REFUNDED'].includes(paymentRow.status)
            && !paymentRow.provider_refund_id) {
            const key = hashIdempotencyRequest({ returnRequestId: row.id, amountMinor: Number(refundMinor) });
            const refund = await client.query<{ id: string }>(
              `INSERT INTO public.refund_requests
                (order_id, payment_transaction_id, return_request_id, amount_minor, reason_code, customer_note, status, requested_by, idempotency_key)
               VALUES ($1,$2,$3,$4,'CUSTOMER_RETURN',$5,'REQUESTED',$6,$7) RETURNING id`,
              [row.order_id, paymentRow.id, row.id, Number(refundMinor), `Return ${row.return_number}`, actorId, key],
            );
            refundRequestId = refund.rows[0]?.id ?? null;
            nextStatus = refundRequestId ? 'REFUND_PENDING' : 'INSPECTED';
          } else nextStatus = 'INSPECTED';
        }
        await client.query(
          'UPDATE public.return_requests SET status = $1, resolved_at = CASE WHEN $1 = \'COMPLETED\' THEN now() ELSE NULL END, updated_at = now() WHERE id = $2',
          [nextStatus, row.id],
        );
        await client.query(
          `INSERT INTO public.order_events (order_id, event_type, actor_id, note, metadata)
           VALUES ($1,'RETURN_INSPECTED',$2,'Return items inspected and dispositioned',$3::jsonb)`,
          [row.order_id, actorId, JSON.stringify({ returnRequestId: row.id, refundRequestId, refundMinor: Number(refundMinor) })],
        );
        await client.query(
          `INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, after_json, reason, correlation_id)
           VALUES ($1,'RETURN_INSPECTED','RETURN_REQUEST',$2,$3::jsonb,'Return inspection completed',$4)`,
          [actorId, row.id, JSON.stringify({ status: nextStatus, refundRequestId, refundMinor: Number(refundMinor) }), request.id],
        );
        await client.query('COMMIT');
        return reply.send({ data: { returnRequestId: row.id, status: nextStatus, refundRequestId, refundMinor: Number(refundMinor) } });
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        request.log.error({ err: error }, 'Return inspection failed');
        return reply.code(500).send({ error: { code: 'RETURN_INSPECTION_FAILED', message: 'Could not complete return inspection' } });
      } finally { client.release(); }
    });
};
