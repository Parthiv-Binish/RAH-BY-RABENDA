import type { FastifyPluginAsync } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { config } from '../../config.js';
import { verifyRazorpayWebhookSignature } from './razorpay-signature.js';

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
          id: string; order_id: string; amount_minor: string; status: string;
        }>(
          `SELECT id, order_id, amount_minor::text, status FROM public.payment_transactions
           WHERE provider = 'RAZORPAY' AND provider_order_id = $1 FOR UPDATE`,
          [payment.order_id],
        );
        const row = transaction.rows[0];
        if (!row) {
          processingStatus = 'IGNORED';
          failureCode = 'PAYMENT_TRANSACTION_NOT_FOUND';
        } else if (Number(row.amount_minor) !== payment.amount) {
          processingStatus = 'FAILED';
          failureCode = 'PAYMENT_AMOUNT_MISMATCH';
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
            const orderPaymentStatus = targetStatus;
            if (targetStatus === 'CAPTURED') {
              await client.query(
                "UPDATE public.orders SET payment_status = 'CAPTURED', updated_at = now() WHERE id = $1 AND payment_status IN ('PENDING','AUTHORIZED')",
                [row.order_id],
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
            void orderPaymentStatus;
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
