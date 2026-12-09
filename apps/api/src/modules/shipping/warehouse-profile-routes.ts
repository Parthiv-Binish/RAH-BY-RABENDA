import type { FastifyPluginAsync } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { requirePermission } from '../access/guards.js';

type Options = { database: Pool | null };
const warehouseScope = (request: Parameters<import('fastify').preHandlerHookHandler>[0]) => ({
  type: 'WAREHOUSE' as const, id: String((request.params as { warehouseId?: string }).warehouseId ?? ''),
});
const profileSchema = z.strictObject({
  pickupPostOfficeId: z.string().uuid(),
  addressLine1: z.string().trim().min(5).max(240),
  addressLine2: z.string().trim().max(240).optional(),
  contactName: z.string().trim().min(2).max(120),
  contactPhone: z.string().trim().regex(/^\+?[1-9]\d{9,14}$/),
  active: z.boolean().default(true),
});

export const warehouseShippingProfileRoutes: FastifyPluginAsync<Options> = async (app, { database }) => {
  app.get<{ Params: { warehouseId: string } }>('/:warehouseId/shipping-profile',
    { preHandler: requirePermission(database, 'warehouse.shipping_profile.read', warehouseScope) },
    async (request, reply) => {
      if (!database) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Warehouse profile service is unavailable' } });
      const warehouseId = z.string().uuid().safeParse(request.params.warehouseId);
      if (!warehouseId.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid warehouse id' } });
      const result = await database.query(
        `SELECT wsp.warehouse_id AS "warehouseId", wsp.pickup_post_office_id AS "pickupPostOfficeId",
          pc.code AS "pickupPostalCode", po.name AS "pickupPostOffice", wsp.address_line1 AS "addressLine1",
          wsp.address_line2 AS "addressLine2", wsp.contact_name AS "contactName", wsp.contact_phone AS "contactPhone",
          wsp.active, wsp.updated_at AS "updatedAt"
         FROM public.warehouse_shipping_profiles wsp
         JOIN public.post_offices po ON po.id = wsp.pickup_post_office_id
         JOIN public.postal_codes pc ON pc.id = po.postal_code_id
         WHERE wsp.warehouse_id = $1`,
        [warehouseId.data],
      );
      if (!result.rows[0]) return reply.code(404).send({ error: { code: 'SHIPPING_PROFILE_NOT_FOUND', message: 'Warehouse pickup profile not found' } });
      return reply.send({ data: result.rows[0] });
    });

  app.put<{ Params: { warehouseId: string } }>('/:warehouseId/shipping-profile',
    { preHandler: requirePermission(database, 'warehouse.shipping_profile.manage', warehouseScope) },
    async (request, reply) => {
      if (!database || !request.identity) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Warehouse profile service is unavailable' } });
      const warehouseId = z.string().uuid().safeParse(request.params.warehouseId);
      const parsed = profileSchema.safeParse(request.body);
      if (!warehouseId.success || !parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid warehouse pickup profile' } });
      const actor = await database.query<{ id: string }>(
        "SELECT id FROM public.app_users WHERE auth_issuer = $1 AND auth_subject = $2 AND user_type = 'STAFF' AND status = 'ACTIVE'",
        [request.identity.issuer, request.identity.subject],
      );
      if (!actor.rows[0]) return reply.code(403).send({ error: { code: 'ACTOR_NOT_PROVISIONED', message: 'Staff account is not provisioned' } });
      const warehouse = await database.query("SELECT id FROM public.warehouses WHERE id = $1 AND active = true", [warehouseId.data]);
      if (!warehouse.rows[0]) return reply.code(404).send({ error: { code: 'WAREHOUSE_NOT_FOUND', message: 'Active warehouse not found' } });
      const pickup = await database.query(
        `SELECT po.id FROM public.post_offices po
         JOIN public.postal_codes pc ON pc.id = po.postal_code_id
         JOIN public.countries c ON c.id = pc.country_id
         WHERE po.id = $1 AND po.active = true AND po.delivery_status = 'DELIVERY'
           AND pc.active = true AND c.active = true AND c.iso2 = 'IN'`,
        [parsed.data.pickupPostOfficeId],
      );
      if (!pickup.rows[0]) return reply.code(422).send({ error: { code: 'PICKUP_POST_OFFICE_INVALID', message: 'Select an active Indian delivery post office' } });
      const result = await database.query(
        `INSERT INTO public.warehouse_shipping_profiles
          (warehouse_id, pickup_post_office_id, address_line1, address_line2, contact_name, contact_phone, active, created_by, updated_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8)
         ON CONFLICT (warehouse_id) DO UPDATE SET pickup_post_office_id = EXCLUDED.pickup_post_office_id,
           address_line1 = EXCLUDED.address_line1, address_line2 = EXCLUDED.address_line2,
           contact_name = EXCLUDED.contact_name, contact_phone = EXCLUDED.contact_phone,
           active = EXCLUDED.active, updated_by = EXCLUDED.updated_by, updated_at = now()
         RETURNING warehouse_id AS "warehouseId", pickup_post_office_id AS "pickupPostOfficeId",
           address_line1 AS "addressLine1", address_line2 AS "addressLine2",
           contact_name AS "contactName", contact_phone AS "contactPhone", active`,
        [warehouseId.data, parsed.data.pickupPostOfficeId, parsed.data.addressLine1, parsed.data.addressLine2 ?? null,
          parsed.data.contactName, parsed.data.contactPhone, parsed.data.active, actor.rows[0].id],
      );
      await database.query(
        `INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, after_json, reason, correlation_id)
         VALUES ($1,'WAREHOUSE_SHIPPING_PROFILE_UPSERTED','WAREHOUSE_SHIPPING_PROFILE',$2,$3::jsonb,'Warehouse pickup profile updated',$4)`,
        [actor.rows[0].id, warehouseId.data, JSON.stringify({ warehouseId: warehouseId.data, pickupPostOfficeId: parsed.data.pickupPostOfficeId, active: parsed.data.active }), request.id],
      );
      return reply.send({ data: result.rows[0] });
    });
};
