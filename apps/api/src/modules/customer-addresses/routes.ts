import type { FastifyPluginAsync } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { requireIdentity } from '../identity/oidc.js';
import { customerAddressAuditMetadata, customerAddressDeactivationAuditMetadata } from './audit.js';

type Options = { database: Pool | null };
export const createAddressSchema = z.strictObject({
  addressType: z.enum(['HOME', 'WORK', 'OTHER']).default('HOME'),
  recipientName: z.string().trim().min(2).max(120),
  phone: z.string().trim().regex(/^\+?[1-9]\d{9,14}$/),
  line1: z.string().trim().min(4).max(240),
  line2: z.string().trim().max(240).optional(),
  landmark: z.string().trim().max(160).optional(),
  postalCodeId: z.string().uuid(),
  postOfficeId: z.string().uuid(),
  isDefaultShipping: z.boolean().default(false),
  isDefaultBilling: z.boolean().default(false),
});
const idSchema = z.string().uuid();

async function resolveCustomer(database: Pool, issuer: string, subject: string): Promise<string | null> {
  const result = await database.query<{ id: string }>(
    "SELECT id FROM public.app_users WHERE auth_issuer = $1 AND auth_subject = $2 AND user_type = 'CUSTOMER' AND status = 'ACTIVE' LIMIT 1",
    [issuer, subject],
  );
  return result.rows[0]?.id ?? null;
}

export const customerAddressRoutes: FastifyPluginAsync<Options> = async (app, { database }) => {
  app.addHook('preHandler', requireIdentity);

  app.get('/', async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'ADDRESS_UNAVAILABLE', message: 'Address book is unavailable' } });
    const customerId = await resolveCustomer(database, request.identity.issuer, request.identity.subject);
    if (!customerId) return reply.code(403).send({ error: { code: 'CUSTOMER_NOT_PROVISIONED', message: 'Customer account is not provisioned' } });
    const result = await database.query(
      `SELECT id, address_type AS "addressType", recipient_name AS "recipientName", phone,
        line1, line2, landmark, pc.code AS "postalCode", po.name AS "postOffice",
        c.name AS country, s.name AS state, d.name AS district, ci.name AS city,
        is_default_shipping AS "isDefaultShipping", is_default_billing AS "isDefaultBilling", phone_verified_at AS "phoneVerifiedAt"
       FROM public.customer_addresses a
       JOIN public.postal_codes pc ON pc.id = a.postal_code_id
       JOIN public.post_offices po ON po.id = a.post_office_id
       JOIN public.districts d ON d.id = po.district_id
       JOIN public.states s ON s.id = d.state_id
       JOIN public.countries c ON c.id = s.country_id
       LEFT JOIN public.cities ci ON ci.id = po.city_id
       WHERE a.customer_id = $1 AND a.status = 'ACTIVE'
       ORDER BY a.is_default_shipping DESC, a.created_at DESC`,
      [customerId],
    );
    return reply.send({ data: result.rows });
  });

  app.post('/', async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'ADDRESS_UNAVAILABLE', message: 'Address book is unavailable' } });
    const parsed = createAddressSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid address data', fields: parsed.error.flatten().fieldErrors } });
    const customerId = await resolveCustomer(database, request.identity.issuer, request.identity.subject);
    if (!customerId) return reply.code(403).send({ error: { code: 'CUSTOMER_NOT_PROVISIONED', message: 'Customer account is not provisioned' } });
    const client = await database.connect();
    try {
      await client.query('BEGIN');
      const locality = await client.query<{
        postal_code_id: string; post_office_id: string; country_id: string;
        locality: string; city: string; district: string; state: string;
      }>(
        `SELECT pc.id AS postal_code_id, po.id AS post_office_id, c.id AS country_id,
          po.name AS locality, COALESCE(ci.name, d.name) AS city, d.name AS district, s.name AS state
         FROM public.postal_codes pc
         JOIN public.post_offices po ON po.postal_code_id = pc.id
         JOIN public.districts d ON d.id = po.district_id
         JOIN public.states s ON s.id = d.state_id
         JOIN public.countries c ON c.id = s.country_id
         LEFT JOIN public.cities ci ON ci.id = po.city_id
         WHERE pc.id = $1 AND po.id = $2 AND pc.active = true AND po.active = true
           AND d.active = true AND s.active = true AND c.active = true AND c.iso2 = 'IN'
         FOR SHARE OF pc, po`,
        [parsed.data.postalCodeId, parsed.data.postOfficeId],
      );
      const place = locality.rows[0];
      if (!place) {
        await client.query('ROLLBACK');
        return reply.code(422).send({ error: { code: 'ADDRESS_LOCATION_INVALID', message: 'Select a valid Indian postal code and matching active post office' } });
      }
      if (parsed.data.isDefaultShipping) await client.query('UPDATE public.customer_addresses SET is_default_shipping = false WHERE customer_id = $1 AND status = \'ACTIVE\'', [customerId]);
      if (parsed.data.isDefaultBilling) await client.query('UPDATE public.customer_addresses SET is_default_billing = false WHERE customer_id = $1 AND status = \'ACTIVE\'', [customerId]);
      const inserted = await client.query(
        `INSERT INTO public.customer_addresses
          (customer_id, address_type, recipient_name, phone, line1, line2, landmark,
           postal_code_id, post_office_id, locality_snapshot, city_snapshot, district_snapshot,
           state_snapshot, country_id, is_default_shipping, is_default_billing)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
         RETURNING id, address_type AS "addressType", recipient_name AS "recipientName", phone,
           line1, line2, landmark, locality_snapshot AS locality, city_snapshot AS city,
           district_snapshot AS district, state_snapshot AS state,
           is_default_shipping AS "isDefaultShipping", is_default_billing AS "isDefaultBilling", phone_verified_at AS "phoneVerifiedAt"`,
        [customerId, parsed.data.addressType, parsed.data.recipientName, parsed.data.phone, parsed.data.line1,
          parsed.data.line2 ?? null, parsed.data.landmark ?? null, place.postal_code_id, place.post_office_id,
          place.locality, place.city, place.district, place.state, place.country_id,
          parsed.data.isDefaultShipping, parsed.data.isDefaultBilling],
      );
      const addressId = (inserted.rows[0] as { id?: string } | undefined)?.id;
      if (!addressId) throw new Error('Customer address insert returned no id');
      await client.query(
        `INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, after_json, reason)
         VALUES ($1,'CUSTOMER_ADDRESS_CREATED','CUSTOMER_ADDRESS',$2,$3::jsonb,'Customer created a saved address')`,
        [customerId, addressId, JSON.stringify(customerAddressAuditMetadata(parsed.data))],
      );
      await client.query('COMMIT');
      return reply.code(201).send({ data: inserted.rows[0] });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      request.log.error({ err: error }, 'Customer address creation failed');
      return reply.code(500).send({ error: { code: 'ADDRESS_CREATE_FAILED', message: 'Could not save address' } });
    } finally { client.release(); }
  });

  app.put<{ Params: { addressId: string } }>('/:addressId', async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'ADDRESS_UNAVAILABLE', message: 'Address book is unavailable' } });
    const parsedId = idSchema.safeParse(request.params.addressId);
    const parsed = createAddressSchema.safeParse(request.body);
    if (!parsedId.success || !parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid address id or address data' } });
    const customerId = await resolveCustomer(database, request.identity.issuer, request.identity.subject);
    if (!customerId) return reply.code(403).send({ error: { code: 'CUSTOMER_NOT_PROVISIONED', message: 'Customer account is not provisioned' } });
    const client = await database.connect();
    try {
      await client.query('BEGIN');
      const current = await client.query(
        "SELECT id FROM public.customer_addresses WHERE id = $1 AND customer_id = $2 AND status = 'ACTIVE' FOR UPDATE",
        [parsedId.data, customerId],
      );
      if (!current.rows[0]) {
        await client.query('ROLLBACK');
        return reply.code(404).send({ error: { code: 'ADDRESS_NOT_FOUND', message: 'Address not found' } });
      }
      const locality = await client.query<{
        postal_code_id: string; post_office_id: string; country_id: string;
        locality: string; city: string; district: string; state: string;
      }>(
        `SELECT pc.id AS postal_code_id, po.id AS post_office_id, c.id AS country_id,
          po.name AS locality, COALESCE(ci.name, d.name) AS city, d.name AS district, s.name AS state
         FROM public.postal_codes pc
         JOIN public.post_offices po ON po.postal_code_id = pc.id
         JOIN public.districts d ON d.id = po.district_id
         JOIN public.states s ON s.id = d.state_id
         JOIN public.countries c ON c.id = s.country_id
         LEFT JOIN public.cities ci ON ci.id = po.city_id
         WHERE pc.id = $1 AND po.id = $2 AND pc.active = true AND po.active = true
           AND d.active = true AND s.active = true AND c.active = true AND c.iso2 = 'IN'
         FOR SHARE OF pc, po`,
        [parsed.data.postalCodeId, parsed.data.postOfficeId],
      );
      const place = locality.rows[0];
      if (!place) {
        await client.query('ROLLBACK');
        return reply.code(422).send({ error: { code: 'ADDRESS_LOCATION_INVALID', message: 'Select a valid Indian postal code and matching active post office' } });
      }
      if (parsed.data.isDefaultShipping) {
        await client.query("UPDATE public.customer_addresses SET is_default_shipping = false WHERE customer_id = $1 AND status = 'ACTIVE'", [customerId]);
      }
      if (parsed.data.isDefaultBilling) {
        await client.query("UPDATE public.customer_addresses SET is_default_billing = false WHERE customer_id = $1 AND status = 'ACTIVE'", [customerId]);
      }
      const updated = await client.query(
        `UPDATE public.customer_addresses SET
          address_type = $3, recipient_name = $4, phone = $5, line1 = $6, line2 = $7, landmark = $8,
          postal_code_id = $9, post_office_id = $10, locality_snapshot = $11, city_snapshot = $12,
          district_snapshot = $13, state_snapshot = $14, country_id = $15,
          is_default_shipping = $16, is_default_billing = $17, updated_at = now()
         WHERE id = $1 AND customer_id = $2
         RETURNING id, address_type AS "addressType", recipient_name AS "recipientName", phone,
           line1, line2, landmark, locality_snapshot AS locality, city_snapshot AS city,
           district_snapshot AS district, state_snapshot AS state,
           is_default_shipping AS "isDefaultShipping", is_default_billing AS "isDefaultBilling"`,
        [parsedId.data, customerId, parsed.data.addressType, parsed.data.recipientName, parsed.data.phone,
          parsed.data.line1, parsed.data.line2 ?? null, parsed.data.landmark ?? null, place.postal_code_id,
          place.post_office_id, place.locality, place.city, place.district, place.state, place.country_id,
          parsed.data.isDefaultShipping, parsed.data.isDefaultBilling],
      );
      await client.query(
        `INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, after_json, reason)
         VALUES ($1,'CUSTOMER_ADDRESS_UPDATED','CUSTOMER_ADDRESS',$2,$3::jsonb,'Customer updated a saved address')`,
        [customerId, parsedId.data, JSON.stringify({ addressType: parsed.data.addressType,
          isDefaultShipping: parsed.data.isDefaultShipping, isDefaultBilling: parsed.data.isDefaultBilling })],
      );
      await client.query('COMMIT');
      return reply.send({ data: updated.rows[0] });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      request.log.error({ err: error }, 'Customer address update failed');
      return reply.code(500).send({ error: { code: 'ADDRESS_UPDATE_FAILED', message: 'Could not update address' } });
    } finally { client.release(); }
  });

  app.delete<{ Params: { addressId: string } }>('/:addressId', async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'ADDRESS_UNAVAILABLE', message: 'Address book is unavailable' } });
    const parsedId = idSchema.safeParse(request.params.addressId);
    if (!parsedId.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid address id' } });
    const customerId = await resolveCustomer(database, request.identity.issuer, request.identity.subject);
    if (!customerId) return reply.code(403).send({ error: { code: 'CUSTOMER_NOT_PROVISIONED', message: 'Customer account is not provisioned' } });
    const client = await database.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query(
        `UPDATE public.customer_addresses SET status = 'INACTIVE', is_default_shipping = false,
          is_default_billing = false, updated_at = now()
         WHERE id = $1 AND customer_id = $2 AND status = 'ACTIVE' RETURNING id`,
        [parsedId.data, customerId],
      );
      if (!result.rows[0]) {
        await client.query('ROLLBACK');
        return reply.code(404).send({ error: { code: 'ADDRESS_NOT_FOUND', message: 'Address not found' } });
      }
      await client.query(
        `INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, after_json, reason)
         VALUES ($1,'CUSTOMER_ADDRESS_DEACTIVATED','CUSTOMER_ADDRESS',$2,$3::jsonb,'Customer removed a saved address')`,
        [customerId, parsedId.data, JSON.stringify(customerAddressDeactivationAuditMetadata())],
      );
      await client.query('COMMIT');
      return reply.code(204).send();
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      request.log.error({ err: error }, 'Customer address deactivation failed');
      return reply.code(500).send({ error: { code: 'ADDRESS_DELETE_FAILED', message: 'Could not remove address' } });
    } finally { client.release(); }
  });
};
