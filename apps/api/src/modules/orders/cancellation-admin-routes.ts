import type { FastifyPluginAsync } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { requirePermission } from '../access/guards.js';
import { hashIdempotencyRequest } from '../checkout/idempotency.js';
import { releaseStockReservation } from '../inventory/reservations.js';
import { canTransitionOrder, transitionOrderStatus, type OrderStatus } from '../orders/state-machine.js';

type Options = { database: Pool | null };
const globalScope = () => ({ type: 'GLOBAL' as const });
const decisionSchema = z.strictObject({
  decision: z.enum(['APPROVE','REJECT']),
  resolutionNote: z.string().trim().min(3).max(500),
});

async function resolveStaff(database: Pool, issuer: string, subject: string): Promise<string | null> {
  const result = await database.query<{ id: string }>(
    "SELECT id FROM public.app_users WHERE auth_issuer = $1 AND auth_subject = $2 AND user_type = 'STAFF' AND status = 'ACTIVE' LIMIT 1",
    [issuer, subject],
  );
  return result.rows[0]?.id ?? null;
}

export const cancellationAdminRoutes: FastifyPluginAsync<Options> = async (app, { database }) => {
  app.get('/cancellations', { preHandler: requirePermission(database, 'orders.cancellation.read', globalScope) }, async (request, reply) => {
    if (!database) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Cancellation queue is unavailable' } });
    const result = await database.query(
      `SELECT cr.id AS "requestId", cr.order_id AS "orderId", o.order_number AS "orderNumber",
        o.order_status AS "orderStatus", o.payment_status AS "paymentStatus",
        o.grand_total_minor::text AS "grandTotalMinor", cr.reason_code AS reason,
        cr.customer_note AS "customerNote", cr.status, cr.requested_at AS "requestedAt"
       FROM public.order_cancellation_requests cr
       JOIN public.orders o ON o.id = cr.order_id
       WHERE cr.status IN ('REQUESTED','APPROVED')
       ORDER BY cr.requested_at ASC LIMIT 100`,
    );
    return reply.send({ data: result.rows });
  });

  app.post<{ Params: { requestId: string } }>('/cancellations/:requestId/decision',
    { preHandler: requirePermission(database, 'orders.cancellation.manage', globalScope) },
    async (request, reply) => {
      if (!database || !request.identity) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Cancellation review is unavailable' } });
      const requestId = z.string().uuid().safeParse(request.params.requestId);
      const parsed = decisionSchema.safeParse(request.body);
      if (!requestId.success || !parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid cancellation decision' } });
      const actorId = await resolveStaff(database, request.identity.issuer, request.identity.subject);
      if (!actorId) return reply.code(403).send({ error: { code: 'STAFF_NOT_PROVISIONED', message: 'Staff account is not provisioned' } });
      const client = await database.connect();
      try {
        await client.query('BEGIN');
        const cancellationResult = await client.query<{
          id: string; order_id: string; customer_id: string; reason_code: string; status: string;
          order_status: OrderStatus; payment_status: string; grand_total_minor: string;
        }>(
          `SELECT cr.id, cr.order_id, cr.customer_id, cr.reason_code, cr.status,
            o.order_status, o.payment_status, o.grand_total_minor::text
           FROM public.order_cancellation_requests cr
           JOIN public.orders o ON o.id = cr.order_id
           WHERE cr.id = $1 FOR UPDATE OF cr, o`,
          [requestId.data],
        );
        const cancellation = cancellationResult.rows[0];
        if (!cancellation) {
          await client.query('ROLLBACK');
          return reply.code(404).send({ error: { code: 'CANCELLATION_NOT_FOUND', message: 'Cancellation request not found' } });
        }
        if (cancellation.status !== 'REQUESTED' || cancellation.order_status !== 'CANCEL_REQUESTED') {
          await client.query('ROLLBACK');
          return reply.code(409).send({ error: { code: 'CANCELLATION_NOT_PENDING', message: 'Cancellation request is no longer pending review' } });
        }

        if (parsed.data.decision === 'REJECT') {
          const previous = await client.query<{ from_status: OrderStatus | null }>(
            `SELECT from_status FROM public.order_events
             WHERE order_id = $1 AND event_type = 'ORDER_STATUS_CHANGED' AND to_status = 'CANCEL_REQUESTED'
             ORDER BY created_at DESC LIMIT 1`,
            [cancellation.order_id],
          );
          const restoreStatus = previous.rows[0]?.from_status;
          if (!restoreStatus || !canTransitionOrder('CANCEL_REQUESTED', restoreStatus)) {
            await client.query('ROLLBACK');
            return reply.code(409).send({ error: { code: 'ORDER_STATE_RESTORE_UNAVAILABLE', message: 'Previous order state cannot be restored automatically' } });
          }
          await transitionOrderStatus(client, cancellation.order_id, restoreStatus, {
            actorId, note: 'Cancellation request rejected',
            metadata: { cancellationRequestId: cancellation.id },
          });
          await client.query(
            `UPDATE public.order_cancellation_requests SET status = 'REJECTED', reviewed_by = $1,
              reviewed_at = now(), resolution_note = $2 WHERE id = $3`,
            [actorId, parsed.data.resolutionNote, cancellation.id],
          );
          await client.query(
            `INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, after_json, reason, correlation_id)
             VALUES ($1,'ORDER_CANCELLATION_REJECTED','ORDER_CANCELLATION_REQUEST',$2,$3::jsonb,$4,$5)`,
            [actorId, cancellation.id, JSON.stringify({ orderId: cancellation.order_id, restoredStatus: restoreStatus }), parsed.data.resolutionNote, request.id],
          );
          await client.query('COMMIT');
          return reply.send({ data: { requestId: cancellation.id, status: 'REJECTED', orderStatus: restoreStatus } });
        }

        const payment = await client.query<{ id: string; status: string }>(
          "SELECT id, status FROM public.payment_transactions WHERE order_id = $1 ORDER BY created_at DESC LIMIT 1 FOR UPDATE",
          [cancellation.order_id],
        );
        const paymentTransaction = payment.rows[0] ?? null;
        const paymentState = paymentTransaction?.status ?? 'NO_PAYMENT';
        if (paymentState === 'CAPTURED' && cancellation.payment_status !== 'CAPTURED') {
          await client.query('ROLLBACK');
          return reply.code(409).send({ error: { code: 'PAYMENT_STATE_MISMATCH', message: 'Payment records require reconciliation before cancellation' } });
        }
        if (paymentState === 'CAPTURED' && cancellation.payment_status === 'CAPTURED') {
          if (!paymentTransaction) throw new Error('Captured payment transaction is missing');
          const refundKey = hashIdempotencyRequest({ cancellationRequestId: cancellation.id, kind: 'FULL_ORDER_CANCELLATION_REFUND' });
          const refund = await client.query<{ id: string }>(
            `INSERT INTO public.refund_requests
              (order_id, payment_transaction_id, amount_minor, reason_code, customer_note, status, requested_by, idempotency_key)
             VALUES ($1,$2,$3,'ORDER_CANCELLATION',$4,'REQUESTED',$5,$6)
             ON CONFLICT (idempotency_key) DO NOTHING RETURNING id`,
            [cancellation.order_id, paymentTransaction.id, cancellation.grand_total_minor,
              parsed.data.resolutionNote, actorId, refundKey],
          );
          let refundId = refund.rows[0]?.id;
          if (!refundId) {
            const existingRefund = await client.query<{ id: string }>(
              'SELECT id FROM public.refund_requests WHERE idempotency_key = $1', [refundKey],
            );
            refundId = existingRefund.rows[0]?.id;
          }
          if (!refundId) throw new Error('Refund request could not be recorded');
          await client.query(
            `UPDATE public.order_cancellation_requests SET status = 'APPROVED', reviewed_by = $1,
              reviewed_at = now(), resolution_note = $2 WHERE id = $3`,
            [actorId, parsed.data.resolutionNote, cancellation.id],
          );
          await client.query(
            `INSERT INTO public.order_events (order_id, event_type, actor_id, note, metadata)
             VALUES ($1,'ORDER_CANCELLATION_APPROVED_REFUND_PENDING',$2,'Cancellation approved pending refund',$3::jsonb)`,
            [cancellation.order_id, actorId, JSON.stringify({ cancellationRequestId: cancellation.id, refundRequestId: refundId })],
          );
          await client.query(
            `INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, after_json, reason, correlation_id)
             VALUES ($1,'ORDER_CANCELLATION_APPROVED_REFUND_PENDING','ORDER_CANCELLATION_REQUEST',$2,$3::jsonb,$4,$5)`,
            [actorId, cancellation.id, JSON.stringify({ orderId: cancellation.order_id, refundRequestId: refundId }), parsed.data.resolutionNote, request.id],
          );
          await client.query('COMMIT');
          return reply.send({ data: { requestId: cancellation.id, status: 'APPROVED', orderStatus: 'CANCEL_REQUESTED', refundRequestId: refundId, refundStatus: 'REQUESTED' } });
        }

        if (['CREATED','PENDING','AUTHORIZED','REFUND_PENDING','PARTIALLY_REFUNDED','REFUNDED','DISPUTED'].includes(paymentState)
          || cancellation.payment_status === 'AUTHORIZED' || cancellation.payment_status === 'CAPTURED') {
          await client.query('ROLLBACK');
          return reply.code(409).send({ error: { code: 'PAYMENT_ACTION_REQUIRED', message: 'Payment must be voided or refunded through the payment workflow before cancellation can complete' } });
        }

        const consumed = await client.query<{ count: string }>(
          "SELECT count(*)::text AS count FROM public.stock_reservations WHERE order_id = $1 AND status = 'CONSUMED'",
          [cancellation.order_id],
        );
        if (Number(consumed.rows[0]?.count ?? 0) > 0) {
          await client.query('ROLLBACK');
          return reply.code(409).send({ error: { code: 'STOCK_REVERSAL_REQUIRED', message: 'Consumed stock requires a separate controlled stock-reversal workflow' } });
        }
        const activeReservations = await client.query<{ id: string }>(
          "SELECT id FROM public.stock_reservations WHERE order_id = $1 AND status = 'ACTIVE' ORDER BY id FOR UPDATE",
          [cancellation.order_id],
        );
        for (const reservation of activeReservations.rows) await releaseStockReservation(client, reservation.id);
        await transitionOrderStatus(client, cancellation.order_id, 'CANCELLED', {
          actorId, note: 'Cancellation approved; unpaid/failed payment and stock reservations closed',
          metadata: { cancellationRequestId: cancellation.id, releasedReservations: activeReservations.rows.length },
        });
        await client.query(
          `UPDATE public.order_cancellation_requests SET status = 'COMPLETED', reviewed_by = $1,
            reviewed_at = now(), completed_at = now(), resolution_note = $2 WHERE id = $3`,
          [actorId, parsed.data.resolutionNote, cancellation.id],
        );
        await client.query(
          `INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, after_json, reason, correlation_id)
           VALUES ($1,'ORDER_CANCELLATION_COMPLETED','ORDER_CANCELLATION_REQUEST',$2,$3::jsonb,$4,$5)`,
          [actorId, cancellation.id, JSON.stringify({ orderId: cancellation.order_id, releasedReservations: activeReservations.rows.length }), parsed.data.resolutionNote, request.id],
        );
        await client.query('COMMIT');
        return reply.send({ data: { requestId: cancellation.id, status: 'COMPLETED', orderStatus: 'CANCELLED' } });
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        request.log.error({ err: error }, 'Cancellation decision failed');
        return reply.code(500).send({ error: { code: 'CANCELLATION_DECISION_FAILED', message: 'Could not process cancellation decision' } });
      } finally { client.release(); }
    });
};
