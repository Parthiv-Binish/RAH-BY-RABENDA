import type { FastifyPluginAsync } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { config } from '../../config.js';
import { verifyRazorpayWebhookSignature } from './razorpay-signature.js';
import { consumeStockReservation } from '../inventory/reservations.js';
import { canTransitionOrder, transitionOrderStatus, type OrderStatus } from '../orders/state-machine.js';

type Options = { database: Pool | null };
const paymentWebhookSchema = z.object({
  event: z.string().min(1).max(120),
  payload: z.object({
    payment: z.object({
      entity: z.object({
        id: z.string().min(1).max(120),
        order_id: z.string().min(1).max(120).nullable().optional(),
        amount: z.number().int().positive().optional(),
        currency: z.string().length(3).optional(),
        status: z.string().optional(),
      }).passthrough(),
    }).optional(),
  }).passthrough().optional(),
}).passthrough();

export const razorpayWebhookRoutes: FastifyPluginAsync<Options> = async (app, { database }) => {
  // This encapsulated parser preserves the exact byte sequence needed for HMAC verification.
  app.addContentTypeParser('application/json', { parseAs: 'buffer' }, (_request, body, done) => done(null, body));

  app.post('/webhook', async (request, reply) => {
    if (!database) return reply.code(503).send({ error: { code: 'PAYMENT_WEBHOOK_UNAVAILABLE', message: 'Payment webhook is unavailable' } });
    if (!config.RAZORPAY_WEBHOOK_SECRET) return reply.code(503).send({ error: { code: 'PAYMENT_WEBHOOK_NOT_CONFIGURED', message: 'Payment webhook secret is not configured' } });
    const rawBody = Buffer.isBuffer(request.body) ? request.body : null;
    const signatureHeader = request.headers['x-razorpay-signature'];
    const eventIdHeader = request.headers['x-razorpay-event-id'];
    const signature = Array.isArray(signatureHeader) ? signatureHeader[0] : signatureHeader;
    const eventId = Array.isArray(eventIdHeader) ? eventIdHeader[0] : eventIdHeader;
    if (!rawBody || !signature || !eventId || eventId.length > 160) {
      return reply.code(400).send({ error: { code: 'WEBHOOK_HEADERS_INVALID', message: 'Webhook body or required headers are missing' } });
    }
    if (!verifyRazorpayWebhookSignature(rawBody, signature, config.RAZORPAY_WEBHOOK_SECRET)) {
      return reply.code(401).send({ error: { code: 'WEBHOOK_SIGNATURE_INVALID', message: 'Webhook signature is invalid' } });
    }
    let decoded: unknown;
    try { decoded = JSON.parse(rawBody.toString('utf8')); }
    catch { return reply.code(400).send({ error: { code: 'WEBHOOK_BODY_INVALID', message: 'Webhook body is not valid JSON' } }); }
    const parsed = paymentWebhookSchema.safeParse(decoded);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'WEBHOOK_BODY_INVALID', message: 'Webhook event structure is invalid' } });

    const event = parsed.data;
    const payment = event.payload?.payment?.entity;
    const entityId = payment?.id ?? null;
    const client = await database.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [eventId]);
      const duplicate = await client.query(
        "SELECT id FROM public.payment_webhook_events WHERE provider = 'RAZORPAY' AND provider_event_id = $1",
        [eventId],
      );
      if (duplicate.rows[0]) {
        await client.query('COMMIT');
        return reply.send({ received: true, duplicate: true });
      }

      const mapping: Record<string, 'AUTHORIZED' | 'CAPTURED' | 'FAILED'> = {
        'payment.authorized': 'AUTHORIZED',
        'payment.captured': 'CAPTURED',
        'payment.failed': 'FAILED',
      };
      const targetStatus = mapping[event.event];
      let processingStatus: 'PROCESSED' | 'IGNORED' | 'FAILED' = 'IGNORED';
      let failureCode: string | null = null;

      if (targetStatus && payment?.order_id && payment.amount && payment.currency === 'INR') {
        const transaction = await client.query<{
          id: string; order_id: string; amount_minor: string; status: string; provider_payment_id: string | null; order_status: OrderStatus; payment_status: string;
        }>(
          `SELECT pt.id, pt.order_id, pt.amount_minor::text, pt.status, pt.provider_payment_id,
             o.order_status, o.payment_status
           FROM public.payment_transactions pt JOIN public.orders o ON o.id = pt.order_id
           WHERE pt.provider = 'RAZORPAY' AND pt.provider_order_id = $1 FOR UPDATE OF pt, o`,
          [payment.order_id],
        );
        const row = transaction.rows[0];
        if (!row) {
          processingStatus = 'IGNORED';
          failureCode = 'PAYMENT_TRANSACTION_NOT_FOUND';
        } else if (Number(row.amount_minor) !== payment.amount) {
          processingStatus = 'FAILED';
          failureCode = 'PAYMENT_AMOUNT_MISMATCH';
        } else if (row.provider_payment_id && row.provider_payment_id !== payment.id) {
          processingStatus = 'FAILED';
          failureCode = 'PAYMENT_ID_MISMATCH';
        } else if (targetStatus === 'CAPTURED' && row.status === 'CAPTURED' && row.payment_status === 'CAPTURED') {
          processingStatus = 'IGNORED';
          failureCode = 'PAYMENT_ALREADY_CAPTURED';
        } else {
          const allowedCurrent = targetStatus === 'AUTHORIZED'
            ? ['CREATED', 'PENDING', 'AUTHORIZED']
            : targetStatus === 'CAPTURED'
              ? ['CREATED', 'PENDING', 'AUTHORIZED', 'CAPTURED']
              : ['CREATED', 'PENDING', 'FAILED'];
          if (allowedCurrent.includes(row.status)) {
            await client.query(
              `UPDATE public.payment_transactions SET provider_payment_id = COALESCE(provider_payment_id, $1),
                 status = $2, updated_at = now() WHERE id = $3`,
              [payment.id, targetStatus, row.id],
            );
            if (targetStatus === 'CAPTURED') {
              await client.query(
                "UPDATE public.orders SET payment_status = 'CAPTURED', updated_at = now() WHERE id = $1 AND payment_status IN ('PENDING','AUTHORIZED')",
                [row.order_id],
              );
              const counts = await client.query<{ active_count: string; consumed_count: string; item_count: string }>(
                `SELECT
                  (SELECT count(*) FROM public.stock_reservations WHERE order_id = $1 AND status = 'ACTIVE')::text AS active_count,
                  (SELECT count(*) FROM public.stock_reservations WHERE order_id = $1 AND status = 'CONSUMED')::text AS consumed_count,
                  (SELECT count(*) FROM public.order_items WHERE order_id = $1)::text AS item_count`,
                [row.order_id],
              );
              const activeCount = Number(counts.rows[0]?.active_count ?? 0);
              const consumedCount = Number(counts.rows[0]?.consumed_count ?? 0);
              const itemCount = Number(counts.rows[0]?.item_count ?? 0);
              let stockConsumed = itemCount > 0 && consumedCount === itemCount;
              if (!stockConsumed && itemCount > 0 && activeCount === itemCount) {
                const activeReservations = await client.query<{ id: string }>(
                  "SELECT id FROM public.stock_reservations WHERE order_id = $1 AND status = 'ACTIVE' ORDER BY id FOR UPDATE",
                  [row.order_id],
                );
                for (const reservation of activeReservations.rows) await consumeStockReservation(client, reservation.id);
                stockConsumed = true;
              }
              const currentOrder = await client.query<{ order_status: OrderStatus }>(
                'SELECT order_status FROM public.orders WHERE id = $1 FOR UPDATE', [row.order_id],
              );
              const currentStatus = currentOrder.rows[0]?.order_status;
              if (stockConsumed && currentStatus && canTransitionOrder(currentStatus, 'CONFIRMED')) {
                await transitionOrderStatus(client, row.order_id, 'CONFIRMED', {
                  note: 'Payment captured and reserved stock consumed',
                  metadata: { paymentTransactionId: row.id, providerPaymentId: payment.id },
                });
              } else if (!stockConsumed && currentStatus && canTransitionOrder(currentStatus, 'ON_HOLD')) {
                await transitionOrderStatus(client, row.order_id, 'ON_HOLD', {
                  note: 'Payment captured but stock reservation is unavailable; manual fulfilment review required',
                  metadata: { paymentTransactionId: row.id, providerPaymentId: payment.id, activeReservations: activeCount, consumedReservations: consumedCount, orderItems: itemCount },
                });
              }
              await client.query(
                `INSERT INTO public.order_events (order_id, event_type, note, metadata)
                 VALUES ($1,'PAYMENT_CAPTURED',$2,$3::jsonb)`,
                [row.order_id, stockConsumed ? 'Payment captured; stock allocation consumed' : 'Payment captured; order requires fulfilment review',
                  JSON.stringify({ paymentTransactionId: row.id, providerPaymentId: payment.id, stockConsumed })],
              );
            } else if (targetStatus === 'AUTHORIZED') {
              await client.query(
                "UPDATE public.orders SET payment_status = 'AUTHORIZED', updated_at = now() WHERE id = $1 AND payment_status = 'PENDING'",
                [row.order_id],
              );
            } else {
              await client.query(
                "UPDATE public.orders SET payment_status = 'FAILED', updated_at = now() WHERE id = $1 AND payment_status = 'PENDING'",
                [row.order_id],
              );
            }
            processingStatus = 'PROCESSED';
          } else {
            processingStatus = 'IGNORED';
            failureCode = 'PAYMENT_STATE_NOT_APPLICABLE';
          }
        }
      }

      await client.query(
        `INSERT INTO public.payment_webhook_events
          (provider, provider_event_id, event_type, entity_id, amount_minor, payment_status, signature_verified, processing_status, error_code, processed_at)
         VALUES ('RAZORPAY',$1,$2,$3,$4,$5,true,$6,$7,now())`,
        [eventId, event.event, entityId, payment?.amount ?? null, targetStatus ?? null, processingStatus, failureCode],
      );
      await client.query('COMMIT');
      return reply.send({ received: true, processingStatus });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      request.log.error({ err: error }, 'Razorpay webhook processing failed');
      return reply.code(503).send({ error: { code: 'WEBHOOK_PROCESSING_FAILED', message: 'Webhook could not be processed; provider may retry' } });
    } finally { client.release(); }
  });
};
