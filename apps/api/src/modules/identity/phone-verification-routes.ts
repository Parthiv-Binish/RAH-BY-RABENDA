import type { FastifyPluginAsync } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { config } from '../../config.js';
import { sendWhatsAppText } from '../../infrastructure/notifications/client.js';
import { requireIdentity } from './oidc.js';
import { createPhoneVerificationCode, hashPhoneVerificationCode, verifyPhoneVerificationCode } from './phone-verification.js';

type Options = { database: Pool | null };
const requestSchema = z.strictObject({ addressId: z.string().uuid() });
const verifySchema = z.strictObject({ addressId: z.string().uuid(), code: z.string().regex(/^\d{6}$/) });
const E164 = /^\+[1-9][0-9]{7,14}$/;

async function resolveCustomer(database: Pool, issuer: string, subject: string): Promise<string | null> {
  const result = await database.query<{ id: string }>(
    "SELECT id FROM public.app_users WHERE auth_issuer = $1 AND auth_subject = $2 AND user_type = 'CUSTOMER' AND status = 'ACTIVE' LIMIT 1",
    [issuer, subject],
  );
  return result.rows[0]?.id ?? null;
}

export const customerPhoneVerificationRoutes: FastifyPluginAsync<Options> = async (app, { database }) => {
  app.addHook('preHandler', requireIdentity);

  app.post('/phone/request', async (request, reply) => {
    if (!database || !request.identity || !config.CUSTOMER_OTP_HMAC_SECRET
      || !config.NOTIFICATION_SERVICE_URL || !config.NOTIFICATION_SERVICE_TOKEN) {
      return reply.code(503).send({ error: { code: 'PHONE_VERIFICATION_UNAVAILABLE', message: 'Phone verification is temporarily unavailable' } });
    }
    const parsed = requestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Select a valid saved address' } });
    const customerId = await resolveCustomer(database, request.identity.issuer, request.identity.subject);
    if (!customerId) return reply.code(403).send({ error: { code: 'CUSTOMER_NOT_PROVISIONED', message: 'Customer account is not provisioned' } });

    const client = await database.connect();
    let phone = '';
    let code = '';
    let challengeId = '';
    try {
      await client.query('BEGIN');
      const address = await client.query<{ phone: string; iso2: string }>(
        "SELECT a.phone, c.iso2 FROM public.customer_addresses a JOIN public.countries c ON c.id = a.country_id WHERE a.id = $1 AND a.customer_id = $2 AND a.status = 'ACTIVE' FOR UPDATE OF a",
        [parsed.data.addressId, customerId],
      );
      const savedPhone = address.rows[0]?.phone.trim() ?? '';
      const country = address.rows[0]?.iso2 ?? '';
      phone = savedPhone.startsWith('+') ? savedPhone : country === 'IN' && /^[6-9][0-9]{9}$/.test(savedPhone) ? '+91' + savedPhone : '';
      if (!E164.test(phone)) {
        await client.query('ROLLBACK');
        return reply.code(422).send({ error: { code: 'PHONE_FORMAT_INVALID', message: 'Save this phone number in international format, including country code, before verification' } });
      }
      const recent = await client.query<{ count: string; latest: Date | null }>(
        "SELECT count(*)::text AS count, max(created_at) AS latest FROM public.customer_phone_verification_challenges WHERE customer_id = $1 AND address_id = $2 AND created_at > now() - interval '24 hours'",
        [customerId, parsed.data.addressId],
      );
      const count = Number(recent.rows[0]?.count ?? 0);
      const latest = recent.rows[0]?.latest;
      if (count >= 5 || (latest && Date.now() - new Date(latest).getTime() < 60_000)) {
        await client.query('ROLLBACK');
        return reply.code(429).send({ error: { code: 'OTP_RATE_LIMITED', message: 'Please wait before requesting another verification code' } });
      }
      code = createPhoneVerificationCode();
      const hash = hashPhoneVerificationCode(config.CUSTOMER_OTP_HMAC_SECRET, customerId, parsed.data.addressId, code);
      await client.query(
        "UPDATE public.customer_phone_verification_challenges SET consumed_at = now() WHERE customer_id = $1 AND address_id = $2 AND consumed_at IS NULL",
        [customerId, parsed.data.addressId],
      );
      const created = await client.query<{ id: string }>(
        "INSERT INTO public.customer_phone_verification_challenges (customer_id, address_id, phone_e164, code_hmac, expires_at) VALUES ($1,$2,$3,$4,now() + interval '5 minutes') RETURNING id",
        [customerId, parsed.data.addressId, phone, hash],
      );
      challengeId = created.rows[0]?.id ?? '';
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      request.log.error({ err: error }, 'Phone verification challenge creation failed');
      return reply.code(500).send({ error: { code: 'OTP_REQUEST_FAILED', message: 'Could not request a verification code' } });
    } finally {
      client.release();
    }

    try {
      await sendWhatsAppText(
        phone,
        'Your RAH BY RABENDA verification code is ' + code + '. It expires in 5 minutes. Do not share this code with anyone.',
        'phone-verify-' + challengeId,
      );
      return reply.code(202).send({ data: { status: 'sent', channel: 'WHATSAPP', expiresInSeconds: 300 } });
    } catch (error) {
      await database.query(
        'UPDATE public.customer_phone_verification_challenges SET consumed_at = now() WHERE id = $1 AND consumed_at IS NULL',
        [challengeId],
      ).catch(() => undefined);
      request.log.warn({ err: error }, 'Phone verification WhatsApp delivery failed');
      return reply.code(502).send({ error: { code: 'OTP_DELIVERY_FAILED', message: 'WhatsApp could not accept the verification message; request a new code later' } });
    }
  });

  app.post('/phone/verify', async (request, reply) => {
    if (!database || !request.identity || !config.CUSTOMER_OTP_HMAC_SECRET) {
      return reply.code(503).send({ error: { code: 'PHONE_VERIFICATION_UNAVAILABLE', message: 'Phone verification is temporarily unavailable' } });
    }
    const parsed = verifySchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Enter the six digit verification code' } });
    const customerId = await resolveCustomer(database, request.identity.issuer, request.identity.subject);
    if (!customerId) return reply.code(403).send({ error: { code: 'CUSTOMER_NOT_PROVISIONED', message: 'Customer account is not provisioned' } });

    const client = await database.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query<{ id: string; code_hmac: string; attempts: number; phone_e164: string; current_phone: string; iso2: string }>(
        "SELECT v.id, v.code_hmac, v.attempts, v.phone_e164, a.phone AS current_phone, c.iso2 FROM public.customer_phone_verification_challenges v JOIN public.customer_addresses a ON a.id = v.address_id JOIN public.countries c ON c.id = a.country_id WHERE v.customer_id = $1 AND v.address_id = $2 AND v.consumed_at IS NULL AND v.expires_at > now() AND v.attempts < 5 AND a.status = 'ACTIVE' ORDER BY v.created_at DESC LIMIT 1 FOR UPDATE OF v, a",
        [customerId, parsed.data.addressId],
      );
      const challenge = result.rows[0];
      if (!challenge) {
        await client.query('ROLLBACK');
        return reply.code(400).send({ error: { code: 'OTP_INVALID_OR_EXPIRED', message: 'The code is invalid or expired. Request a new one.' } });
      }
      const savedPhone = challenge.current_phone.trim();
      const currentPhone = savedPhone.startsWith('+') ? savedPhone : challenge.iso2 === 'IN' && /^[6-9][0-9]{9}$/.test(savedPhone) ? '+91' + savedPhone : '';
      const valid = currentPhone === challenge.phone_e164 && verifyPhoneVerificationCode(
        config.CUSTOMER_OTP_HMAC_SECRET, customerId, parsed.data.addressId, parsed.data.code, challenge.code_hmac,
      );
      if (!valid) {
        const nextAttempts = challenge.attempts + 1;
        await client.query(
          "UPDATE public.customer_phone_verification_challenges SET attempts = $2, consumed_at = CASE WHEN $2 >= 5 THEN now() ELSE consumed_at END WHERE id = $1",
          [challenge.id, nextAttempts],
        );
        await client.query('COMMIT');
        return reply.code(400).send({ error: { code: 'OTP_INVALID_OR_EXPIRED', message: 'The code is invalid or expired. Request a new one.' } });
      }
      await client.query(
        'UPDATE public.customer_phone_verification_challenges SET consumed_at = now() WHERE id = $1',
        [challenge.id],
      );
      const updated = await client.query(
        "UPDATE public.customer_addresses SET phone_verified_at = now() WHERE id = $1 AND customer_id = $2 AND status = 'ACTIVE' RETURNING id",
        [parsed.data.addressId, customerId],
      );
      if (!updated.rows[0]) throw new Error('Customer address changed during verification');
      await client.query('COMMIT');
      return reply.send({ data: { verified: true } });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      request.log.error({ err: error }, 'Phone verification confirmation failed');
      return reply.code(500).send({ error: { code: 'OTP_VERIFY_FAILED', message: 'Could not verify this phone number' } });
    } finally {
      client.release();
    }
  });
};
