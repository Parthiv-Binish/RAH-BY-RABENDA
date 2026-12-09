import { createHmac, timingSafeEqual } from 'node:crypto';

function safeHexEqual(expectedHex: string, receivedHex: string): boolean {
  if (!/^[0-9a-f]{64}$/i.test(receivedHex)) return false;
  const expected = Buffer.from(expectedHex, 'hex');
  const received = Buffer.from(receivedHex, 'hex');
  return expected.length === received.length && timingSafeEqual(expected, received);
}

/** Verify a Razorpay webhook using the exact raw request body bytes. */
export function verifyRazorpayWebhookSignature(rawBody: Buffer, signature: string, webhookSecret: string): boolean {
  if (!webhookSecret || !signature) return false;
  const expected = createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
  return safeHexEqual(expected, signature);
}

/** Verify the checkout callback signature; never trust the browser callback without this server check. */
export function verifyRazorpayCheckoutSignature(orderId: string, paymentId: string, signature: string, keySecret: string): boolean {
  if (!orderId || !paymentId || !keySecret || !signature) return false;
  const expected = createHmac('sha256', keySecret).update(`${orderId}|${paymentId}`).digest('hex');
  return safeHexEqual(expected, signature);
}
