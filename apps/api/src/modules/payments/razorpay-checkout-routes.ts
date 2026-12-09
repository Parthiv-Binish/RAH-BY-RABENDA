import type { FastifyPluginAsync } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { config } from '../../config.js';
import { claimIdempotency, completeIdempotency, IdempotencyConflictError, hashIdempotencyRequest } from '../checkout/idempotency.js';
import { createRazorpayOrder, RazorpayApiError } from './razorpay-client.js';
import { verifyRazorpayCheckoutSignature } from './razorpay-signature.js';
import { decidePaymentAttempt } from './payment-attempt-policy.js';
import { requireIdentity } from '../identity/oidc.js';

type Options = { database: Pool | null };
const verifySchema = z.strictObject({
  orderId: z.string().uuid(),
  razorpayOrderId: z.string().min(1).max(120),
  razorpayPaymentId: z.string().min(1).max(120),
  razorpaySignature: z.string().regex(/^[0-9a-f]{64}$/i),
});

async function resolveCustomer(database: Pool, issuer: string, subject: string): Promise<string | null> {
  const result = await database.query<{ id: string }>(
    "SELECT id FROM public.app_users WHERE auth_issuer = $1 AND auth_subject = $2 AND user_type = 'CUSTOMER' AND status = 'ACTIVE' LIMIT 1",
    [issuer, subject],
  );
  return result.rows[0]?.id ?? null;
}

export const razorpayCheckoutRoutes: FastifyPluginAsync<Options> = async (app, { database }) => {
  app.addHook('preHandler', requireIdentity);

  app.post<{ Params: { orderId: string } }>('/orders/:orderId', async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'PAYMENT_UNAVAILABLE', message: 'Payment initiation is unavailable' } });
    if (!config.RAZORPAY_KEY_ID || !config.RAZORPAY_KEY_SECRET) return reply.code(503).send({ error: { code: 'PAYMENT_PROVIDER_NOT_CONFIGURED', message: 'Razorpay credentials are not configured' } });
    const orderId = z.string().uuid().safeParse(request.params.orderId);
    if (!orderId.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid order id' } });
    const header = request.headers['idempotency-key'];
    const idempotencyKey = Array.isArray(header) ? header[0] : header;
    if (!idempotencyKey || !/^[A-Za-z0-9._:-]{8,128}$/.test(idempotencyKey)) {
      return reply.code(400).send({ error: { code: 'IDEMPOTENCY_KEY_REQUIRED', message: 'A valid Idempotency-Key header is required' } });
    }
    const customerId = await resolveCustomer(database, request.identity.issuer, request.identity.subject);
    if (!customerId) return reply.code(403).send({ error: { code: 'CUSTOMER_NOT_PROVISIONED', message: 'Customer account is not provisioned' } });

    const client = await database.connect();
    try {
      await client.query('BEGIN');
      const scope = `checkout:razorpay:${customerId}:${orderId.data}`;
      const idempotency = await claimIdempotency(client, scope, idempotencyKey, { orderId: orderId.data });
      if (idempotency.replay) {
        await client.query('COMMIT');
        return reply.code(idempotency.status).send(idempotency.body);
      }

      const orderResult = await client.query<{
        id: string; order_number: string; grand_total_minor: string; order_status: string; payment_status: string;
      }>(
        `SELECT id, order_number, grand_total_minor::text, order_status, payment_status
         FROM public.orders WHERE id = $1 AND customer_id = $2 FOR UPDATE`,
        [orderId.data, customerId],
      );
      const order = orderResult.rows[0];
      if (!order) {
        await client.query('ROLLBACK');
        return reply.code(404).send({ error: { code: 'ORDER_NOT_FOUND', message: 'Order not found' } });
      }
      if (order.order_status !== 'PLACED' || !['PENDING', 'FAILED'].includes(order.payment_status)) {
        await client.query('ROLLBACK');
        return reply.code(409).send({ error: { code: 'ORDER_NOT_PAYABLE', message: 'Order is not in a payable state' } });
      }
      const amountMinor = Number(order.grand_total_minor);
      if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
        await client.query('ROLLBACK');
        return reply.code(422).send({ error: { code: 'ORDER_AMOUNT_INVALID', message: 'Order amount is invalid' } });
      }
      const reservationState = await client.query<{ active_count: string; item_count: string }>(
        `SELECT
          (SELECT count(*) FROM public.stock_reservations WHERE order_id = $1 AND status = 'ACTIVE')::text AS active_count,
          (SELECT count(*) FROM public.order_items WHERE order_id = $1)::text AS item_count`,
        [order.id],
      );
      if (!reservationState.rows[0] || Number(reservationState.rows[0].active_count) !== Number(reservationState.rows[0].item_count)
        || Number(reservationState.rows[0].item_count) === 0) {
        await client.query('ROLLBACK');
        return reply.code(409).send({ error: { code: 'STOCK_RESERVATION_EXPIRED', message: 'Order stock reservation is no longer active; contact support before payment' } });
      }
      await client.query(
        `UPDATE public.stock_reservations SET expires_at = GREATEST(expires_at, now() + interval '15 minutes')
         WHERE order_id = $1 AND status = 'ACTIVE'`,
        [order.id],
      );

      const existing = await client.query<{
        id: string; provider_order_id: string | null; amount_minor: string; status: string; attempt_count: string;
      }>(
        `SELECT id, provider_order_id, amount_minor::text, status, count(*) OVER()::text AS attempt_count
         FROM public.payment_transactions WHERE order_id = $1 AND provider = 'RAZORPAY'
         ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
        [order.id],
      );
      let paymentTransactionId: string;
      let providerOrderId: string;
      const payment = existing.rows[0];
      const attemptDecision = decidePaymentAttempt(payment ? {
        status: payment.status, providerOrderId: payment.provider_order_id, amountMinor: Number(payment.amount_minor), attemptCount: Number(payment.attempt_count),
      } : null, amountMinor);
      if (attemptDecision === 'REUSE_PENDING' && payment?.provider_order_id) {
        // A repeated request with a new HTTP idempotency key can safely reuse an open provider order.
        paymentTransactionId = payment.id;
        providerOrderId = payment.provider_order_id;
      } else {
        if (attemptDecision === 'CONFLICT') {
          await client.query('ROLLBACK');
          return reply.code(409).send({ error: { code: 'PAYMENT_ATTEMPT_EXISTS', message: 'This order already has a payment attempt that cannot be retried or reused' } });
        }
        const paymentKey = hashIdempotencyRequest({ customerId, orderId: order.id, idempotencyKey });
        const created = await client.query<{ id: string }>(
          `INSERT INTO public.payment_transactions
            (order_id, provider, amount_minor, currency, status, idempotency_key)
           VALUES ($1,'RAZORPAY',$2,'INR','CREATED',$3) RETURNING id`,
          [order.id, amountMinor, paymentKey],
        );
        const paymentRow = created.rows[0];
        if (!paymentRow) throw new Error('Payment transaction insert returned no row');
        paymentTransactionId = paymentRow.id;
        const razorpayOrder = await createRazorpayOrder({
          keyId: config.RAZORPAY_KEY_ID, keySecret: config.RAZORPAY_KEY_SECRET,
          amountMinor, receipt: order.order_number,
          notes: { internal_order_id: order.id, internal_order_number: order.order_number },
        });
        providerOrderId = razorpayOrder.id;
        await client.query(
          `UPDATE public.payment_transactions SET provider_order_id = $1, status = 'PENDING', updated_at = now()
           WHERE id = $2`,
          [providerOrderId, paymentTransactionId],
        );
        if (order.payment_status === 'FAILED') {
          await client.query(
            "UPDATE public.orders SET payment_status = 'PENDING', updated_at = now() WHERE id = $1 AND payment_status = 'FAILED'",
            [order.id],
          );
          await client.query(
            `INSERT INTO public.order_events (order_id, event_type, note, metadata)
             VALUES ($1,'PAYMENT_RETRY_INITIATED','Customer initiated a new payment attempt after failure',$2::jsonb)`,
            [order.id, JSON.stringify({ paymentTransactionId, previousPaymentTransactionId: payment?.id ?? null })],
          );
        }
        await client.query(
          `INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, after_json, reason, correlation_id)
           VALUES ($1,'RAZORPAY_ORDER_CREATED','PAYMENT_TRANSACTION',$2,$3::jsonb,'Customer payment order created',$4)`,
          [customerId, paymentTransactionId, JSON.stringify({ providerOrderId, amountMinor, currency: 'INR', retry: Boolean(payment) }), request.id],
        );
      }

      const responseBody = { data: {
        paymentTransactionId, razorpayKeyId: config.RAZORPAY_KEY_ID,
        razorpayOrderId: providerOrderId, amount: amountMinor, currency: 'INR',
        orderId: order.id, orderNumber: order.order_number,
      } };
      await completeIdempotency(client, idempotency.recordId, 200, responseBody);
      await client.query('COMMIT');
      return reply.send(responseBody);
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      if (error instanceof IdempotencyConflictError) return reply.code(409).send({ error: { code: 'IDEMPOTENCY_CONFLICT', message: error.message } });
      if (error instanceof RazorpayApiError) return reply.code(503).send({ error: { code: 'PAYMENT_PROVIDER_ERROR', message: error.message } });
      if ((error as { code?: string }).code === '23505') return reply.code(409).send({ error: { code: 'PAYMENT_CONFLICT', message: 'A payment attempt already exists for this order' } });
      request.log.error({ err: error }, 'Razorpay order creation failed');
      return reply.code(500).send({ error: { code: 'PAYMENT_INITIATION_FAILED', message: 'Could not initiate payment' } });
    } finally { client.release(); }
  });

  app.post('/verify', async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'PAYMENT_UNAVAILABLE', message: 'Payment verification is unavailable' } });
    if (!config.RAZORPAY_KEY_SECRET) return reply.code(503).send({ error: { code: 'PAYMENT_PROVIDER_NOT_CONFIGURED', message: 'Razorpay credentials are not configured' } });
    const parsed = verifySchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid payment verification payload' } });
    if (!verifyRazorpayCheckoutSignature(parsed.data.razorpayOrderId, parsed.data.razorpayPaymentId,
      parsed.data.razorpaySignature, config.RAZORPAY_KEY_SECRET)) {
      return reply.code(401).send({ error: { code: 'PAYMENT_SIGNATURE_INVALID', message: 'Payment signature is invalid' } });
    }
    const customerId = await resolveCustomer(database, request.identity.issuer, request.identity.subject);
    if (!customerId) return reply.code(403).send({ error: { code: 'CUSTOMER_NOT_PROVISIONED', message: 'Customer account is not provisioned' } });
    const client = await database.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query<{
        id: string; order_id: string; status: string; provider_payment_id: string | null;
        payment_status: string;
      }>(
        `SELECT pt.id, pt.order_id, pt.status, pt.provider_payment_id, o.payment_status
         FROM public.payment_transactions pt
         JOIN public.orders o ON o.id = pt.order_id
         WHERE o.id = $1 AND o.customer_id = $2 AND pt.provider = 'RAZORPAY'
           AND pt.provider_order_id = $3
         FOR UPDATE OF pt, o`,
        [parsed.data.orderId, customerId, parsed.data.razorpayOrderId],
      );
      const transaction = result.rows[0];
      if (!transaction) {
        await client.query('ROLLBACK');
        return reply.code(404).send({ error: { code: 'PAYMENT_TRANSACTION_NOT_FOUND', message: 'Payment transaction not found' } });
      }
      if (transaction.provider_payment_id && transaction.provider_payment_id !== parsed.data.razorpayPaymentId) {
        await client.query('ROLLBACK');
        return reply.code(409).send({ error: { code: 'PAYMENT_ATTEMPT_MISMATCH', message: 'A different payment attempt is already linked to this transaction' } });
      }
      if (transaction.status === 'CAPTURED' || transaction.payment_status === 'CAPTURED') {
        await client.query('COMMIT');
        return reply.send({ data: { verified: true, paymentStatus: 'CAPTURED' } });
      }
      if (!['CREATED', 'PENDING', 'AUTHORIZED'].includes(transaction.status)) {
        await client.query('ROLLBACK');
        return reply.code(409).send({ error: { code: 'PAYMENT_STATE_CONFLICT', message: 'Payment transaction cannot be authorized from its current state' } });
      }
      const alreadyAuthorized = transaction.status === 'AUTHORIZED' && transaction.provider_payment_id === parsed.data.razorpayPaymentId;
      await client.query(
        `UPDATE public.payment_transactions SET provider_payment_id = $1, status = 'AUTHORIZED', updated_at = now()
         WHERE id = $2 AND (provider_payment_id IS NULL OR provider_payment_id = $1)`,
        [parsed.data.razorpayPaymentId, transaction.id],
      );
      await client.query(
        "UPDATE public.orders SET payment_status = 'AUTHORIZED', updated_at = now() WHERE id = $1 AND payment_status = 'PENDING'",
        [transaction.order_id],
      );
      if (!alreadyAuthorized) {
        await client.query(
          `INSERT INTO public.order_events (order_id, event_type, note, metadata)
           VALUES ($1,'PAYMENT_AUTHORIZED','Razorpay checkout signature verified',$2::jsonb)`,
          [transaction.order_id, JSON.stringify({ paymentTransactionId: transaction.id, providerPaymentId: parsed.data.razorpayPaymentId })],
        );
      }
      await client.query('COMMIT');
      return reply.send({ data: { verified: true, paymentStatus: 'AUTHORIZED' } });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      request.log.error({ err: error }, 'Razorpay checkout signature verification failed');
      return reply.code(500).send({ error: { code: 'PAYMENT_VERIFICATION_FAILED', message: 'Could not verify payment' } });
    } finally { client.release(); }
  });
};
