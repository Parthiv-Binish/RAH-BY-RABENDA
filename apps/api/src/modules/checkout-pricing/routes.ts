import type { FastifyPluginAsync } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { requirePermission } from '../access/guards.js';

type Options = { database: Pool | null };
const globalScope = () => ({ type: 'GLOBAL' as const });
const gstinPattern = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const createPolicySchema = z.strictObject({
  code: z.string().trim().min(3).max(40).regex(/^[A-Z0-9][A-Z0-9_-]+$/),
  sellerGstin: z.string().trim().toUpperCase().regex(gstinPattern),
  sellerStateId: z.string().uuid(),
  priceTaxMode: z.enum(['INCLUSIVE', 'EXCLUSIVE']),
  shippingTaxMode: z.enum(['INCLUSIVE', 'EXCLUSIVE']),
  shippingTaxCategoryId: z.string().uuid(),
  effectiveFrom: z.iso.date(),
  effectiveTo: z.iso.date().optional(),
}).refine((value) => !value.effectiveTo || value.effectiveTo >= value.effectiveFrom, {
  path: ['effectiveTo'], message: 'Effective-to date must not precede effective-from date',
});

export const checkoutPricingPolicyRoutes: FastifyPluginAsync<Options> = async (app, { database }) => {
  app.get('/policies', { preHandler: requirePermission(database, 'finance.checkout_policy.read', globalScope) }, async (_request, reply) => {
    if (!database) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Checkout policy service is unavailable' } });
    const result = await database.query(
      `SELECT p.id, p.code, p.seller_gstin AS "sellerGstin", p.seller_state_id AS "sellerStateId",
        s.name AS "sellerState", p.price_tax_mode AS "priceTaxMode", p.shipping_tax_mode AS "shippingTaxMode",
        p.shipping_tax_category_id AS "shippingTaxCategoryId", tc.code AS "shippingTaxCategory",
        p.effective_from AS "effectiveFrom", p.effective_to AS "effectiveTo",
        p.status, p.activated_at AS "activatedAt"
       FROM public.checkout_pricing_policies p
       JOIN public.states s ON s.id = p.seller_state_id
       JOIN public.tax_categories tc ON tc.id = p.shipping_tax_category_id
       ORDER BY p.created_at DESC`,
    );
    return reply.send({ data: result.rows });
  });

  app.post('/policies', { preHandler: requirePermission(database, 'finance.checkout_policy.manage', globalScope) }, async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Checkout policy service is unavailable' } });
    const parsed = createPolicySchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid checkout pricing policy', fields: parsed.error.flatten().fieldErrors } });
    const actor = await database.query<{ id: string }>(
      "SELECT id FROM public.app_users WHERE auth_issuer = $1 AND auth_subject = $2 AND user_type = 'STAFF' AND status = 'ACTIVE'",
      [request.identity.issuer, request.identity.subject],
    );
    if (!actor.rows[0]) return reply.code(403).send({ error: { code: 'ACTOR_NOT_PROVISIONED', message: 'Staff account is not provisioned' } });
    const state = await database.query(
      "SELECT s.id FROM public.states s JOIN public.countries c ON c.id = s.country_id WHERE s.id = $1 AND s.active = true AND c.iso2 = 'IN' AND c.active = true",
      [parsed.data.sellerStateId],
    );
    if (!state.rows[0]) return reply.code(422).send({ error: { code: 'SELLER_STATE_INVALID', message: 'Select an active Indian seller registration state' } });
    const tax = await database.query(
      "SELECT id FROM public.tax_categories WHERE id = $1 AND active = true AND gst_rate IS NOT NULL",
      [parsed.data.shippingTaxCategoryId],
    );
    if (!tax.rows[0]) return reply.code(422).send({ error: { code: 'SHIPPING_TAX_CATEGORY_INVALID', message: 'Select an active shipping tax category with a configured GST rate' } });
    try {
      const created = await database.query(
        `INSERT INTO public.checkout_pricing_policies
          (code, seller_gstin, seller_state_id, price_tax_mode, shipping_tax_mode, shipping_tax_category_id, effective_from, effective_to, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         RETURNING id, code, status, effective_from AS "effectiveFrom"`,
        [parsed.data.code, parsed.data.sellerGstin, parsed.data.sellerStateId, parsed.data.priceTaxMode, parsed.data.shippingTaxMode,
          parsed.data.shippingTaxCategoryId, parsed.data.effectiveFrom, parsed.data.effectiveTo ?? null, actor.rows[0].id],
      );
      return reply.code(201).send({ data: created.rows[0] });
    } catch (error) {
      if ((error as { code?: string }).code === '23505') return reply.code(409).send({ error: { code: 'POLICY_CODE_CONFLICT', message: 'Policy code already exists' } });
      request.log.error({ err: error }, 'Checkout policy creation failed');
      return reply.code(500).send({ error: { code: 'POLICY_CREATE_FAILED', message: 'Could not create checkout policy' } });
    }
  });

  app.post<{ Params: { policyId: string } }>('/policies/:policyId/activate', { preHandler: requirePermission(database, 'finance.checkout_policy.manage', globalScope) }, async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Checkout policy service is unavailable' } });
    const policyId = z.string().uuid().safeParse(request.params.policyId);
    if (!policyId.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid policy id' } });
    const client = await database.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT pg_advisory_xact_lock(hashtext('checkout-pricing-policy-active'))");
      const actor = await client.query<{ id: string }>(
        "SELECT id FROM public.app_users WHERE auth_issuer = $1 AND auth_subject = $2 AND user_type = 'STAFF' AND status = 'ACTIVE' FOR SHARE",
        [request.identity.issuer, request.identity.subject],
      );
      if (!actor.rows[0]) { await client.query('ROLLBACK'); return reply.code(403).send({ error: { code: 'ACTOR_NOT_PROVISIONED', message: 'Staff account is not provisioned' } }); }
      const selected = await client.query<{ id: string; effective_from: string; effective_to: string | null }>(
        "SELECT id, effective_from::text, effective_to::text FROM public.checkout_pricing_policies WHERE id = $1 AND status = 'DRAFT' FOR UPDATE",
        [policyId.data],
      );
      const policy = selected.rows[0];
      if (!policy) { await client.query('ROLLBACK'); return reply.code(404).send({ error: { code: 'DRAFT_POLICY_NOT_FOUND', message: 'Draft policy not found' } }); }
      const today = new Date().toISOString().slice(0, 10);
      if (policy.effective_from > today || (policy.effective_to !== null && policy.effective_to < today)) {
        await client.query('ROLLBACK');
        return reply.code(422).send({ error: { code: 'POLICY_NOT_EFFECTIVE', message: 'Policy effective dates must include today before activation' } });
      }
      const configuration = await client.query(
        `SELECT 1 FROM public.checkout_pricing_policies p
         JOIN public.states s ON s.id = p.seller_state_id AND s.active = true
         JOIN public.countries c ON c.id = s.country_id AND c.iso2 = 'IN' AND c.active = true
         JOIN public.tax_categories tc ON tc.id = p.shipping_tax_category_id AND tc.active = true AND tc.gst_rate IS NOT NULL
           AND (tc.effective_from IS NULL OR tc.effective_from <= CURRENT_DATE)
           AND (tc.effective_to IS NULL OR tc.effective_to >= CURRENT_DATE)
         WHERE p.id = $1`,
        [policyId.data],
      );
      if (!configuration.rows[0]) {
        await client.query('ROLLBACK');
        return reply.code(422).send({ error: { code: 'POLICY_CONFIGURATION_INVALID', message: 'Seller state or shipping GST category is no longer active and valid' } });
      }
      await client.query("UPDATE public.checkout_pricing_policies SET status = 'RETIRED' WHERE status = 'ACTIVE'");
      const activated = await client.query(
        `UPDATE public.checkout_pricing_policies SET status = 'ACTIVE', activated_by = $1, activated_at = now()
         WHERE id = $2 RETURNING id, code, status, activated_at AS "activatedAt"`,
        [actor.rows[0].id, policyId.data],
      );
      await client.query(
        `INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, after_json, reason, correlation_id)
         VALUES ($1,'CHECKOUT_POLICY_ACTIVATED','CHECKOUT_PRICING_POLICY',$2,$3::jsonb,'Finance activated checkout pricing policy',$4)`,
        [actor.rows[0].id, policyId.data, JSON.stringify(activated.rows[0]), request.id],
      );
      await client.query('COMMIT');
      return reply.send({ data: activated.rows[0] });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      request.log.error({ err: error }, 'Checkout policy activation failed');
      return reply.code(500).send({ error: { code: 'POLICY_ACTIVATION_FAILED', message: 'Could not activate checkout policy' } });
    } finally { client.release(); }
  });
};
