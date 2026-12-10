import { createDatabasePool } from '../infrastructure/database/pool.js';
import { sendOrderEmail, sendOrderWhatsApp } from '../infrastructure/notifications/client.js';

type OutboxRow = {
  id: string;
  channel: 'EMAIL' | 'WHATSAPP';
  recipient: string;
  payload: { orderNumber?: unknown; amountMinor?: unknown };
  idempotency_key: string;
  attempts: number;
};

const database = createDatabasePool();
if (!database) throw new Error('DATABASE_URL is required for notification outbox delivery');

let sent = 0;
let retried = 0;
let failed = 0;

try {
  const client = await database.connect();
  let batch: OutboxRow[] = [];
  try {
    await client.query('BEGIN');
    await client.query("DELETE FROM public.notification_outbox WHERE status IN ('SENT','FAILED') AND created_at < now() - interval '90 days'");
    await client.query("DELETE FROM public.customer_phone_verification_challenges WHERE expires_at < now() - interval '30 days' OR consumed_at < now() - interval '30 days'");
    await client.query(
      "UPDATE public.notification_outbox SET status = 'FAILED', locked_at = NULL, last_error_code = 'RETRY_LIMIT_EXCEEDED' WHERE status = 'SENDING' AND attempts >= 5 AND locked_at < now() - interval '10 minutes'",
    );
    const due = await client.query<OutboxRow>(
      "SELECT id, channel, recipient, payload, idempotency_key, attempts FROM public.notification_outbox WHERE attempts < 5 AND ((status = 'PENDING' AND next_attempt_at <= now()) OR (status = 'SENDING' AND locked_at < now() - interval '10 minutes')) ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 25",
    );
    batch = due.rows;
    for (const row of batch) {
      await client.query(
        "UPDATE public.notification_outbox SET status = 'SENDING', locked_at = now(), attempts = attempts + 1 WHERE id = $1",
        [row.id],
      );
      row.attempts += 1;
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }

  for (const row of batch) {
    try {
      const orderNumber = row.payload.orderNumber;
      const amountMinor = row.payload.amountMinor;
      if (typeof orderNumber !== 'string' || !Number.isSafeInteger(amountMinor) || Number(amountMinor) < 1) {
        throw new Error('Invalid notification payload');
      }
      if (row.channel === 'EMAIL') {
        await sendOrderEmail(row.recipient, orderNumber, Number(amountMinor));
      } else if (row.channel === 'WHATSAPP') {
        await sendOrderWhatsApp(row.recipient, orderNumber, Number(amountMinor));
      } else {
        throw new Error('Unsupported notification channel');
      }
      await database.query(
        "UPDATE public.notification_outbox SET status = 'SENT', sent_at = now(), locked_at = NULL, last_error_code = NULL WHERE id = $1 AND status = 'SENDING'",
        [row.id],
      );
      sent += 1;
    } catch {
      const terminal = row.attempts >= 5;
      const delaySeconds = Math.min(60 * (2 ** Math.max(0, row.attempts - 1)), 3600);
      await database.query(
        "UPDATE public.notification_outbox SET status = $2, next_attempt_at = now() + ($3 * interval '1 second'), locked_at = NULL, last_error_code = $4 WHERE id = $1 AND status = 'SENDING'",
        [row.id, terminal ? 'FAILED' : 'PENDING', delaySeconds, terminal ? 'RETRY_LIMIT_EXCEEDED' : 'PROVIDER_DELIVERY_FAILED'],
      );
      if (terminal) failed += 1;
      else retried += 1;
    }
  }
  process.stdout.write(`Notification outbox: sent=${sent} retry_scheduled=${retried} failed=${failed} claimed=${batch.length}\n`);
} finally {
  await database.end();
}
