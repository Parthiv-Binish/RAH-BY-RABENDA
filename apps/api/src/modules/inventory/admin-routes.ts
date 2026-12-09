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
          sb.available_qty AS "availableQty", sb.version, sb.updated_at AS "updatedAt",
          (sb.available_qty <= 5) AS "lowStock"
         FROM public.stock_balances sb
         JOIN public.product_variants pv ON pv.id = sb.variant_id
         JOIN public.products p ON p.id = pv.product_id
         JOIN public.warehouses w ON w.id = sb.warehouse_id
         WHERE ($1::uuid IS NULL OR sb.warehouse_id = $1)
           AND ($2::boolean = false OR sb.available_qty <= 5)
         ORDER BY sb.available_qty ASC, w.code, p.product_code, pv.sku
         LIMIT $3`,
        [warehouseId ?? null, lowStockOnly === 'true', limit],
      );
      return reply.send({ data: result.rows });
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
