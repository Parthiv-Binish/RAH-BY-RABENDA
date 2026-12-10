import type { FastifyPluginAsync } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { requirePermission } from '../access/guards.js';

type Options = { database: Pool | null };
const globalScope = () => ({ type: 'GLOBAL' as const });
export const auditQuerySchema = z.strictObject({
  action: z.string().trim().min(2).max(100).optional(),
  entityType: z.string().trim().min(2).max(80).optional(),
  entityId: z.string().trim().min(1).max(120).optional(),
  from: z.string().datetime({ offset: true }).optional(),
  to: z.string().datetime({ offset: true }).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
}).refine((value) => !value.from || !value.to || value.from <= value.to, {
  message: 'Start time must not be later than end time',
});

export const auditAdminRoutes: FastifyPluginAsync<Options> = async (app, { database }) => {
  app.get('/', { preHandler: requirePermission(database, 'audit.read', globalScope) }, async (request, reply) => {
    if (!database) return reply.code(503).send({ error: { code: 'AUDIT_UNAVAILABLE', message: 'Audit history is unavailable' } });
    const parsed = auditQuerySchema.safeParse(request.query);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid audit filters' } });
    try {
      const result = await database.query(
        `SELECT al.id, al.action, al.entity_type AS "entityType", al.entity_id AS "entityId",
          al.reason, al.correlation_id AS "correlationId", al.created_at AS "createdAt",
          COALESCE(sp.employee_code, 'Non-staff / system') AS "actorEmployeeCode"
         FROM public.audit_logs al
         LEFT JOIN public.staff_profiles sp ON sp.user_id = al.actor_id
         WHERE ($1::text IS NULL OR al.action ILIKE '%' || $1 || '%')
           AND ($2::text IS NULL OR al.entity_type = $2)
           AND ($3::text IS NULL OR al.entity_id = $3)
           AND ($4::timestamptz IS NULL OR al.created_at >= $4)
           AND ($5::timestamptz IS NULL OR al.created_at <= $5)
         ORDER BY al.created_at DESC, al.id DESC
         LIMIT $6`,
        [parsed.data.action ?? null, parsed.data.entityType ?? null, parsed.data.entityId ?? null,
          parsed.data.from ?? null, parsed.data.to ?? null, parsed.data.limit],
      );
      return reply.send({ data: result.rows });
    } catch (error) {
      request.log.error({ err: error }, 'Audit history query failed');
      return reply.code(503).send({ error: { code: 'AUDIT_UNAVAILABLE', message: 'Audit history is unavailable' } });
    }
  });
};
