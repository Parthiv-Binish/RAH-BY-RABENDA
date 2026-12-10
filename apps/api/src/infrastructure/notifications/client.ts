import { config } from '../../config.js';

type NotificationResult = { accepted: boolean; messageId?: string };

async function deliver(path: string, payload: Record<string, string>, idempotencyKey: string): Promise<NotificationResult> {
  if (!config.NOTIFICATION_SERVICE_URL || !config.NOTIFICATION_SERVICE_TOKEN) {
    throw new Error('Notification service is not configured');
  }
  const response = await fetch(new URL(path, config.NOTIFICATION_SERVICE_URL), {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-notification-token': config.NOTIFICATION_SERVICE_TOKEN,
      'idempotency-key': idempotencyKey,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(40_000),
  });
  if (!response.ok) throw new Error(`Notification delivery failed with status ${response.status}`);
  const result: unknown = await response.json();
  if (!result || typeof result !== 'object' || !('accepted' in result) || result.accepted !== true) {
    throw new Error('Notification provider did not confirm acceptance');
  }
  return result as NotificationResult;
}

export function sendOrderWhatsApp(to: string, orderNumber: string, amountMinor: number): Promise<NotificationResult> {
  const amount = (amountMinor / 100).toLocaleString('en-IN', { style: 'currency', currency: 'INR' });
  return deliver('/v1/whatsapp/send', {
    to,
    text: `RAH BY RABENDA: Your order ${orderNumber} has been placed. Order total: ${amount}. We will share further updates here. For help, contact our support team through your account.`,
  }, `order-placed-${orderNumber}`);
}

export function sendEmail(to: string, subject: string, text: string, idempotencyKey: string): Promise<NotificationResult> {
  return deliver('/v1/email/send', { to, subject, text }, idempotencyKey);
}

export function sendWhatsAppText(to: string, text: string, idempotencyKey: string): Promise<NotificationResult> {
  return deliver('/v1/whatsapp/send', { to, text }, idempotencyKey);
}

export function sendOrderEmail(to: string, orderNumber: string, amountMinor: number): Promise<NotificationResult> {
  const amount = (amountMinor / 100).toLocaleString('en-IN', { style: 'currency', currency: 'INR' });
  return sendEmail(
    to,
    'Your RAH BY RABENDA order ' + orderNumber + ' is placed',
    'Thank you for shopping with RAH BY RABENDA. Your order ' + orderNumber + ' has been placed. Order total: ' + amount + '. We will share further updates through your account.',
    'order-email-' + orderNumber,
  );
}
