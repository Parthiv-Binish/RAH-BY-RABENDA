import type { FastifyPluginAsync } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { config } from '../../config.js';
import { requirePermission } from '../access/guards.js';
import { releaseStockReservation, restockConsumedReservation } from '../inventory/reservations.js';
import { canTransitionOrder, transitionOrderStatus, type OrderStatus } from '../orders/state-machine.js';
import { createRazorpayRefund, RazorpayRefundApiError } from './razorpay-refund-client.js';

type Options = { database: Pool | null };
const globalScope = () => ({ type: 'GLOBAL' as const });
const approveSchema = z.strictObject({ note: z.string().trim().min(3).max(500) });

async function resolveStaff(database: Pool, issuer: string, subject: string): Promise<string | null> {
  const result = await database.query<{ id: string }>(
    "SELECT id FROM public.app_users WHERE auth_issuer = $1 AND auth_subject = $2 AND user_type = 'STAFF' AND status = 'ACTIVE' LIMIT 1",
    [issuer, subject],
  );
  return result.rows[0]?.id ?? null;
}

export const refundAdminRoutes: FastifyPluginAsync<Options> = async (app, { database }) => {
  app.get('/', { preHandler: requirePermission(database, 'orders.refund.approve', globalScope) }, async (_request, reply) => {
    if (!database) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Refund queue is unavailable' } });
    const result = await database.query(
      `SELECT rr.id AS "refundRequestId", rr.order_id AS "orderId", o.order_number AS "orderNumber",
        rr.payment_transaction_id AS "paymentTransactionId", rr.amount_minor::text AS "amountMinor",
        rr.reason_code AS reason, rr.status, rr.created_at AS "createdAt",
        rr.approved_by AS "approvedBy", pt.provider, pt.provider_payment_id AS "providerPaymentId"
       FROM public.refund_requests rr
       JOIN public.orders o ON o.id = rr.order_id
       JOIN public.payment_transactions pt ON pt.id = rr.payment_transaction_id
       WHERE rr.status IN ('REQUESTED','APPROVED','PROCESSING','FAILED')
       ORDER BY rr.created_at ASC LIMIT 100`,
    );
    return reply.send({ data: result.rows });
  });

  app.post<{ Params: { refundRequestId: string } }>('/:refundRequestId/approve',
    { preHandler: requirePermission(database, 'orders.refund.approve', globalScope) },
    async (request, reply) => {
      if (!database || !request.identity) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Refund approval is unavailable' } });
      const refundId = z.string().uuid().safeParse(request.params.refundRequestId);
      const parsed = approveSchema.safeParse(request.body);
      if (!refundId.success || !parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid refund approval request' } });
      const actorId = await resolveStaff(database, request.identity.issuer, request.identity.subject);
      if (!actorId) return reply.code(403).send({ error: { code: 'STAFF_NOT_PROVISIONED', message: 'Staff account is not provisioned' } });
      const client = await database.connect();
      try {
        await client.query('BEGIN');
        const refund = await client.query<{ id: string; status: string; amount_minor: string; payment_status: string; provider_refund_id: string | null; payment_transaction_id: string }>(
          `SELECT rr.id, rr.status, rr.amount_minor::text, o.payment_status, pt.provider_refund_id, rr.payment_transaction_id
           FROM public.refund_requests rr JOIN public.orders o ON o.id = rr.order_id
           JOIN public.payment_transactions pt ON pt.id = rr.payment_transaction_id
           WHERE rr.id = $1 FOR UPDATE OF rr, o, pt`,
          [refundId.data],
        );
        const row = refund.rows[0];
        if (!row) { await client.query('ROLLBACK'); return reply.code(404).send({ error: { code: 'REFUND_NOT_FOUND', message: 'Refund request not found' } }); }
        if (row.status !== 'REQUESTED') { await client.query('ROLLBACK'); return reply.code(409).send({ error: { code: 'REFUND_NOT_REQUESTED', message: 'Refund request is not awaiting approval' } }); }
        if (!['CAPTURED','PARTIALLY_REFUNDED'].includes(row.payment_status)) {
          await client.query('ROLLBACK');
          return reply.code(409).send({ error: { code: 'PAYMENT_NOT_REFUNDABLE', message: 'Order payment is not in a refundable state' } });
        }
        const existingRefund = await client.query(
          "SELECT id FROM public.refund_requests WHERE payment_transaction_id = $1 AND id <> $2 AND status IN ('REQUESTED','APPROVED','PROCESSING','SUCCEEDED') LIMIT 1",
          [row.payment_transaction_id, row.id],
        );
        if (row.provider_refund_id || existingRefund.rows[0]) {
          await client.query('ROLLBACK');
          return reply.code(409).send({ error: { code: 'REFUND_ALREADY_EXISTS', message: 'This payment already has a refund attempt; reconcile it before creating another' } });
        }
        await client.query(
          "UPDATE public.refund_requests SET status = 'APPROVED', approved_by = $1, customer_note = COALESCE(customer_note, $2), updated_at = now() WHERE id = $3",
          [actorId, parsed.data.note, row.id],
        );
        await client.query(
          `INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, after_json, reason, correlation_id)
           VALUES ($1,'REFUND_APPROVED','REFUND_REQUEST',$2,$3::jsonb,$4,$5)`,
          [actorId, row.id, JSON.stringify({ amountMinor: row.amount_minor }), parsed.data.note, request.id],
        );
        await client.query('COMMIT');
        return reply.send({ data: { refundRequestId: row.id, status: 'APPROVED' } });
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        request.log.error({ err: error }, 'Refund approval failed');
        return reply.code(500).send({ error: { code: 'REFUND_APPROVAL_FAILED', message: 'Could not approve refund' } });
      } finally { client.release(); }
    });

  app.post<{ Params: { refundRequestId: string } }>('/:refundRequestId/process',
    { preHandler: requirePermission(database, 'orders.refund.approve', globalScope) },
    async (request, reply) => {
      if (!database || !request.identity) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Refund processing is unavailable' } });
      if (!config.PAYMENTS_ENABLED) return reply.code(503).send({ error: { code: 'PAYMENT_PROVIDER_DISABLED', message: 'Refund processing is disabled until a payment provider is deliberately enabled' } });
      if (!config.RAZORPAY_KEY_ID || !config.RAZORPAY_KEY_SECRET) return reply.code(503).send({ error: { code: 'PAYMENT_PROVIDER_NOT_CONFIGURED', message: 'Razorpay credentials are not configured' } });
      const refundId = z.string().uuid().safeParse(request.params.refundRequestId);
      if (!refundId.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid refund request id' } });
      const actorId = await resolveStaff(database, request.identity.issuer, request.identity.subject);
      if (!actorId) return reply.code(403).send({ error: { code: 'STAFF_NOT_PROVISIONED', message: 'Staff account is not provisioned' } });

      const client = await database.connect();
      let paymentId = '';
      let amountMinor = 0;
      try {
        await client.query('BEGIN');
        const result = await client.query<{
          id: string; status: string; amount_minor: string; provider: string; provider_payment_id: string | null; provider_refund_id: string | null;
          payment_transaction_id: string; order_id: string; order_status: OrderStatus; grand_total_minor: string; payment_amount_minor: string; reason_code: string; return_request_id: string | null;
        }>(
          `SELECT rr.id, rr.status, rr.amount_minor::text, pt.provider, pt.provider_payment_id, pt.provider_refund_id,
            rr.payment_transaction_id, rr.order_id, o.order_status, o.grand_total_minor::text, pt.amount_minor::text AS payment_amount_minor, rr.reason_code, rr.return_request_id
           FROM public.refund_requests rr
           JOIN public.payment_transactions pt ON pt.id = rr.payment_transaction_id
           JOIN public.orders o ON o.id = rr.order_id
           WHERE rr.id = $1 FOR UPDATE OF rr, pt, o`,
          [refundId.data],
        );
        const refund = result.rows[0];
        if (!refund) { await client.query('ROLLBACK'); return reply.code(404).send({ error: { code: 'REFUND_NOT_FOUND', message: 'Refund request not found' } }); }
        if (refund.status !== 'APPROVED') { await client.query('ROLLBACK'); return reply.code(409).send({ error: { code: 'REFUND_NOT_APPROVED', message: 'Only an approved refund can be processed; processing requests require reconciliation' } }); }
        if (refund.provider !== 'RAZORPAY' || !refund.provider_payment_id || refund.provider_refund_id) {
          await client.query('ROLLBACK');
          return reply.code(422).send({ error: { code: 'REFUND_PROVIDER_UNAVAILABLE', message: 'A captured Razorpay payment is required for automated refund processing' } });
        }
        amountMinor = Number(refund.amount_minor);
        if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0 || amountMinor > Number(refund.grand_total_minor) || amountMinor > Number(refund.payment_amount_minor)) {
          await client.query('ROLLBACK');
          return reply.code(422).send({ error: { code: 'REFUND_AMOUNT_INVALID', message: 'Refund amount is outside the refundable order amount' } });
        }
        if (!['CAPTURED','PARTIALLY_REFUNDED'].includes((await client.query<{ status: string }>(
          'SELECT status FROM public.payment_transactions WHERE id = $1', [refund.payment_transaction_id],
        )).rows[0]?.status ?? '')) {
          await client.query('ROLLBACK');
          return reply.code(409).send({ error: { code: 'PAYMENT_NOT_REFUNDABLE', message: 'Payment transaction is not refundable' } });
        }
        paymentId = refund.provider_payment_id;
        await client.query(
          "UPDATE public.refund_requests SET status = 'PROCESSING', updated_at = now() WHERE id = $1",
          [refund.id],
        );
        await client.query(
          "UPDATE public.payment_transactions SET status = 'REFUND_PENDING', updated_at = now() WHERE id = $1",
          [refund.payment_transaction_id],
        );
        await client.query(
          `INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, after_json, reason, correlation_id)
           VALUES ($1,'REFUND_PROCESSING_STARTED','REFUND_REQUEST',$2,$3::jsonb,'Approved refund submitted to provider',$4)`,
          [actorId, refund.id, JSON.stringify({ amountMinor, provider: refund.provider }), request.id],
        );
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        request.log.error({ err: error }, 'Refund processing preparation failed');
        return reply.code(500).send({ error: { code: 'REFUND_PROCESSING_FAILED', message: 'Could not prepare refund' } });
      } finally { client.release(); }

      let providerRefund;
      try {
        providerRefund = await createRazorpayRefund({
          keyId: config.RAZORPAY_KEY_ID, keySecret: config.RAZORPAY_KEY_SECRET,
          paymentId, amountMinor, notes: { refund_request_id: refundId.data },
        });
      } catch (error) {
        if (error instanceof RazorpayRefundApiError && error.status >= 400 && error.status < 500) {
          await database.query(
            "UPDATE public.refund_requests SET status = 'FAILED', updated_at = now() WHERE id = $1 AND status = 'PROCESSING'",
            [refundId.data],
          );
          await database.query(
            "UPDATE public.payment_transactions SET status = 'CAPTURED', updated_at = now() WHERE id = (SELECT payment_transaction_id FROM public.refund_requests WHERE id = $1)",
            [refundId.data],
          );
          return reply.code(502).send({ error: { code: 'REFUND_REJECTED', message: error.message } });
        }
        // Network/provider ambiguity is not retried automatically to avoid issuing a duplicate refund.
        return reply.code(202).send({ data: { refundRequestId: refundId.data, status: 'PROCESSING', reconciliationRequired: true } });
      }

      const finalize = await database.connect();
      try {
        await finalize.query('BEGIN');
        const locked = await finalize.query<{
          order_id: string; payment_transaction_id: string; amount_minor: string; status: string; reason_code: string;
          grand_total_minor: string; order_status: OrderStatus; return_request_id: string | null;
        }>(
          `SELECT rr.order_id, rr.payment_transaction_id, rr.amount_minor::text, rr.status, rr.reason_code,
            o.grand_total_minor::text, o.order_status, rr.return_request_id
           FROM public.refund_requests rr JOIN public.orders o ON o.id = rr.order_id
           WHERE rr.id = $1 FOR UPDATE OF rr, o`,
          [refundId.data],
        );
        const row = locked.rows[0];
        if (!row || row.status !== 'PROCESSING') throw new Error('Refund request is no longer processing');
        const succeeded = providerRefund.status === 'processed';
        const pending = providerRefund.status === 'pending';
        await finalize.query(
          `UPDATE public.refund_requests SET status = $1, updated_at = now() WHERE id = $2`,
          [succeeded ? 'SUCCEEDED' : pending ? 'PROCESSING' : 'FAILED', refundId.data],
        );
        await finalize.query(
          `UPDATE public.payment_transactions SET provider_refund_id = $1, status = $2, updated_at = now()
           WHERE id = $3`,
          [providerRefund.id, succeeded ? (amountMinor >= Number(row.grand_total_minor) ? 'REFUNDED' : 'PARTIALLY_REFUNDED') : pending ? 'REFUND_PENDING' : 'CAPTURED', row.payment_transaction_id],
        );
        if (succeeded) {
          const fullyRefunded = amountMinor >= Number(row.grand_total_minor);
          await finalize.query(
            'UPDATE public.orders SET payment_status = $1, updated_at = now() WHERE id = $2',
            [fullyRefunded ? 'REFUNDED' : 'PARTIALLY_REFUNDED', row.order_id],
          );
          if (row.reason_code === 'CUSTOMER_RETURN' && row.return_request_id) {
            await finalize.query(
              "UPDATE public.return_requests SET status = 'COMPLETED', resolved_at = now(), updated_at = now() WHERE id = $1 AND status = 'REFUND_PENDING'",
              [row.return_request_id],
            );
          }
          if (fullyRefunded && row.order_status === 'CANCEL_REQUESTED' && row.reason_code === 'ORDER_CANCELLATION') {
            const reservations = await finalize.query<{ id: string; status: string }>(
              'SELECT id, status FROM public.stock_reservations WHERE order_id = $1 ORDER BY id FOR UPDATE',
              [row.order_id],
            );
            for (const reservation of reservations.rows) {
              if (reservation.status === 'CONSUMED') await restockConsumedReservation(finalize, reservation.id, refundId.data, actorId);
              else if (reservation.status === 'ACTIVE') await releaseStockReservation(finalize, reservation.id);
            }
            if (canTransitionOrder(row.order_status, 'CANCELLED')) {
              await transitionOrderStatus(finalize, row.order_id, 'CANCELLED', {
                actorId, note: 'Cancellation completed after provider refund succeeded',
                metadata: { refundRequestId: refundId.data, providerRefundId: providerRefund.id },
              });
            }
            await finalize.query(
              "UPDATE public.order_cancellation_requests SET status = 'COMPLETED', completed_at = now() WHERE order_id = $1 AND status = 'APPROVED'",
              [row.order_id],
            );
          }
          await finalize.query(
            `INSERT INTO public.order_events (order_id, event_type, actor_id, note, metadata)
             VALUES ($1,'REFUND_SUCCEEDED',$2,'Provider confirmed refund',$3::jsonb)`,
            [row.order_id, actorId, JSON.stringify({ refundRequestId: refundId.data, providerRefundId: providerRefund.id, amountMinor })],
          );
        }
        await finalize.query('COMMIT');
        return reply.code(succeeded ? 200 : pending ? 202 : 502).send({ data: {
          refundRequestId: refundId.data, providerRefundId: providerRefund.id,
          status: succeeded ? 'SUCCEEDED' : pending ? 'PROCESSING' : 'FAILED',
          paymentStatus: succeeded ? (amountMinor >= Number(row.grand_total_minor) ? 'REFUNDED' : 'PARTIALLY_REFUNDED') : pending ? 'REFUND_PENDING' : 'CAPTURED',
        } });
      } catch (error) {
        await finalize.query('ROLLBACK').catch(() => undefined);
        request.log.error({ err: error }, 'Refund finalization failed; provider reconciliation required');
        return reply.code(202).send({ data: { refundRequestId: refundId.data, status: 'PROCESSING', reconciliationRequired: true } });
      } finally { finalize.release(); }
    });
};
