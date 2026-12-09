import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { verifyRazorpayCheckoutSignature, verifyRazorpayWebhookSignature } from './razorpay-signature.js';

describe('Razorpay signature verification', () => {
  it('verifies the exact webhook body bytes', () => {
    const secret = 'test-webhook-secret';
    const body = Buffer.from('{"event":"payment.captured","id":"evt_1"}');
    const signature = createHmac('sha256', secret).update(body).digest('hex');
    expect(verifyRazorpayWebhookSignature(body, signature, secret)).toBe(true);
    expect(verifyRazorpayWebhookSignature(Buffer.from('{}'), signature, secret)).toBe(false);
  });
  it('verifies checkout order/payment signature', () => {
    const secret = 'test-key-secret';
    const orderId = 'order_test_1';
    const paymentId = 'pay_test_1';
    const signature = createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');
    expect(verifyRazorpayCheckoutSignature(orderId, paymentId, signature, secret)).toBe(true);
    expect(verifyRazorpayCheckoutSignature(orderId, 'pay_other', signature, secret)).toBe(false);
  });
  it('rejects malformed signatures and missing secrets', () => {
    expect(verifyRazorpayWebhookSignature(Buffer.from('{}'), 'not-hex', 'secret')).toBe(false);
    expect(verifyRazorpayCheckoutSignature('order', 'payment', '', 'secret')).toBe(false);
  });
});
