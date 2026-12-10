import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { requirePermission } from '../access/guards.js';
import { requireIdentity } from '../identity/oidc.js';

type Options = { database: Pool | null };
const warehouseIdSchema = z.string().uuid();
const balanceQuerySchema = z.object({
  warehouseId: z.string().uuid().optional(),
  lowStockOnly: z.enum(['true', 'false']).default('false'),
  limit: z.coerce.number().int().min(1).max(500).default(200),
});
export const replenishmentPolicySchema = z.strictObject({
  warehouseId: z.string().uuid(),
  variantId: z.string().uuid(),
  reorderPointQty: z.number().int().min(0).max(1000000).nullable(),
  reorderQuantity: z.number().int().min(1).max(1000000).nullable(),
}).refine((value) => (value.reorderPointQty === null) === (value.reorderQuantity === null), { message: 'Set both replenishment values or clear both values' });

const ledgerQuerySchema = z.object({
  warehouseId: z.string().uuid().optional(),
  variantId: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

function inventoryScope(request: FastifyRequest) {
  const query = request.query as { warehouseId?: string };
  return query.warehouseId && warehouseIdSchema.safeParse(query.warehouseId).success
    ? { type: 'WAREHOUSE' as const, id: query.warehouseId }
    : { type: 'GLOBAL' as const };
}

export const inventoryAdminRoutes: FastifyPluginAsync<Options> = async (app, { database }) => {
  app.get('/warehouses', { preHandler: requireIdentity }, async (request, reply) => {
    if (!request.identity) return reply.code(401).send({ error: { code: 'UNAUTHENTICATED', message: 'Authentication required' } });
    if (!request.identity.amr.includes('mfa')) return reply.code(403).send({ error: { code: 'MFA_REQUIRED', message: 'Multi-factor authentication is required for inventory access' } });
    if (!database) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Inventory warehouses are unavailable' } });
    const result = await database.query(
      `SELECT w.id, w.code, w.name
       FROM public.warehouses w
       WHERE w.active = true AND EXISTS (
         SELECT 1 FROM public.user_roles ur
         JOIN public.app_users u ON u.id = ur.user_id
         JOIN public.roles r ON r.id = ur.role_id AND r.scope_type = ur.scope_type
         JOIN public.role_permissions rp ON rp.role_id = r.id
         JOIN public.permissions p ON p.id = rp.permission_id
         WHERE u.auth_subject = $1 AND u.auth_issuer = $2
           AND u.user_type = 'STAFF' AND u.status = 'ACTIVE'
           AND p.code = 'inventory.read'
           AND (ur.expires_at IS NULL OR ur.expires_at > now())
           AND ((ur.scope_type = 'GLOBAL' AND ur.scope_id IS NULL)
             OR (ur.scope_type = 'WAREHOUSE' AND ur.scope_id = w.id))
       )
       ORDER BY w.code`,
      [request.identity.subject, request.identity.issuer],
    );
    return reply.send({ data: result.rows });
  });

  app.get('/balances',
    { preHandler: requirePermission(database, 'inventory.read', inventoryScope) },
    async (request, reply) => {
      if (!database) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Inventory balances are unavailable' } });
      const parsed = balanceQuerySchema.safeParse(request.query);
      if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid inventory filters' } });
      const { warehouseId, lowStockOnly, limit } = parsed.data;
      const result = await database.query(
        `SELECT sb.id, sb.variant_id AS "variantId", p.id AS "productId",
          p.product_code AS "productCode", p.name AS "productName", pv.sku,
          pv.variant_name AS "variantName", w.id AS "warehouseId", w.code AS "warehouseCode",
          w.name AS "warehouseName", sb.on_hand_qty AS "onHandQty",
          sb.reserved_qty AS "reservedQty", sb.blocked_qty AS "blockedQty",
          sb.available_qty AS "availableQty", sb.reorder_point_qty AS "reorderPointQty",
          sb.reorder_quantity AS "reorderQuantity", sb.version, sb.updated_at AS "updatedAt",
          (sb.reorder_point_qty IS NOT NULL AND sb.available_qty <= sb.reorder_point_qty) AS "lowStock"
         FROM public.stock_balances sb
         JOIN public.product_variants pv ON pv.id = sb.variant_id
         JOIN public.products p ON p.id = pv.product_id
         JOIN public.warehouses w ON w.id = sb.warehouse_id
         WHERE ($1::uuid IS NULL OR sb.warehouse_id = $1)
           AND ($2::boolean = false OR (sb.reorder_point_qty IS NOT NULL AND sb.available_qty <= sb.reorder_point_qty))
         ORDER BY sb.available_qty ASC, w.code, p.product_code, pv.sku
         LIMIT $3`,
        [warehouseId ?? null, lowStockOnly === 'true', limit],
      );
      return reply.send({ data: result.rows });
    });

  app.put('/replenishment-policy',
    { preHandler: requirePermission(database, 'inventory.replenishment.configure', (request) => {
      const body = request.body as { warehouseId?: string } | undefined;
      return body?.warehouseId && warehouseIdSchema.safeParse(body.warehouseId).success
        ? { type: 'WAREHOUSE' as const, id: body.warehouseId } : { type: 'GLOBAL' as const };
    }) },
    async (request, reply) => {
      if (!database || !request.identity) return reply.code(503).send({ error: { code: 'INVENTORY_UNAVAILABLE', message: 'Replenishment policy is unavailable' } });
      const parsed = replenishmentPolicySchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid replenishment policy' } });
      const input = parsed.data; const client = await database.connect();
      try {
        await client.query('BEGIN');
        const warehouse = await client.query('SELECT id FROM public.warehouses WHERE id = $1 AND active = true FOR SHARE', [input.warehouseId]);
        if (!warehouse.rows[0]) { await client.query('ROLLBACK'); return reply.code(404).send({ error: { code: 'WAREHOUSE_NOT_FOUND', message: 'Active warehouse not found' } }); }
        const variant = await client.query("SELECT id FROM public.product_variants WHERE id = $1 AND status = 'ACTIVE' FOR SHARE", [input.variantId]);
        if (!variant.rows[0]) { await client.query('ROLLBACK'); return reply.code(404).send({ error: { code: 'VARIANT_NOT_FOUND', message: 'Active product variant not found' } }); }
        const updated = await client.query(
          'INSERT INTO public.stock_balances (variant_id, warehouse_id, reorder_point_qty, reorder_quantity) VALUES ($1,$2,$3,$4) ON CONFLICT (variant_id, warehouse_id) DO UPDATE SET reorder_point_qty = EXCLUDED.reorder_point_qty, reorder_quantity = EXCLUDED.reorder_quantity, version = public.stock_balances.version + 1, updated_at = now() RETURNING variant_id AS "variantId", warehouse_id AS "warehouseId", reorder_point_qty AS "reorderPointQty", reorder_quantity AS "reorderQuantity"',
          [input.variantId, input.warehouseId, input.reorderPointQty, input.reorderQuantity]);
        const actor = await client.query("SELECT id FROM public.app_users WHERE auth_issuer = $1 AND auth_subject = $2 AND user_type = 'STAFF' AND status = 'ACTIVE' FOR SHARE", [request.identity.issuer, request.identity.subject]);
        if (!actor.rows[0]) { await client.query('ROLLBACK'); return reply.code(403).send({ error: { code: 'STAFF_NOT_PROVISIONED', message: 'Staff account is not provisioned' } }); }
        await client.query("INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, after_json, reason, correlation_id) VALUES ($1,'INVENTORY_REPLENISHMENT_POLICY_UPDATED','STOCK_BALANCE',$2,$3::jsonb,'Warehouse replenishment policy configured',$4)", [actor.rows[0].id, input.variantId + ':' + input.warehouseId, JSON.stringify(updated.rows[0]), request.id]);
        await client.query('COMMIT'); return reply.send({ data: updated.rows[0] });
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined); request.log.error({ err: error }, 'Replenishment policy update failed');
        return reply.code(500).send({ error: { code: 'REPLENISHMENT_POLICY_FAILED', message: 'Could not save replenishment policy' } });
      } finally { client.release(); }
    });
  app.get('/ledger',
    { preHandler: requirePermission(database, 'inventory.read', inventoryScope) },
    async (request, reply) => {
      if (!database) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Inventory ledger is unavailable' } });
      const parsed = ledgerQuerySchema.safeParse(request.query);
      if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid inventory ledger filters' } });
      const result = await database.query(
        `SELECT sl.id, sl.variant_id AS "variantId", p.product_code AS "productCode",
          p.name AS "productName", pv.sku, sl.warehouse_id AS "warehouseId",
          w.code AS "warehouseCode", sl.movement_type AS "movementType",
          sl.quantity_delta AS "quantityDelta", sl.reserved_delta AS "reservedDelta",
          sl.blocked_delta AS "blockedDelta", sl.reference_type AS "referenceType",
          sl.reference_id AS "referenceId", sl.reason_code AS "reasonCode",
          sl.unit_cost_minor::text AS "unitCostMinor", sl.created_at AS "createdAt"
         FROM public.stock_ledger sl
         JOIN public.product_variants pv ON pv.id = sl.variant_id
         JOIN public.products p ON p.id = pv.product_id
         JOIN public.warehouses w ON w.id = sl.warehouse_id
         WHERE ($1::uuid IS NULL OR sl.warehouse_id = $1)
           AND ($2::uuid IS NULL OR sl.variant_id = $2)
         ORDER BY sl.created_at DESC, sl.id DESC LIMIT $3`,
        [parsed.data.warehouseId ?? null, parsed.data.variantId ?? null, parsed.data.limit],
      );
      return reply.send({ data: result.rows });
    });
};
