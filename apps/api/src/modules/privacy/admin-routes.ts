import type { FastifyPluginAsync } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { requirePermission } from '../access/guards.js';

type Options = { database: Pool | null };
const globalScope = () => ({ type: 'GLOBAL' as const });
const querySchema = z.object({
  status: z.string().trim().min(1).max(40).optional(),
  requestType: z.enum(['ACCESS','CORRECTION','ERASURE','CONSENT_WITHDRAWAL','GRIEVANCE','NOMINATION']).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const privacyAdminRoutes: FastifyPluginAsync<Options> = async (app, { database }) => {
  app.get('/requests', {
    preHandler: requirePermission(database, 'privacy.request.read', globalScope),
  }, async (request, reply) => {
    if (!database) return reply.code(503).send({ error: { code: 'PRIVACY_UNAVAILABLE', message: 'Privacy case queue is unavailable' } });
    const parsed = querySchema.safeParse(request.query);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid privacy case filters' } });
    try {
      const result = await database.query(
        `SELECT pr.id, pr.request_number AS "requestNumber", pr.request_type AS "requestType",
          pr.status, pr.verification_status AS "verificationStatus",
          pr.received_at AS "receivedAt", pr.resolved_at AS "resolvedAt",
          pr.requester_id AS "requesterId"
         FROM public.privacy_requests pr
         WHERE ($1::text IS NULL OR pr.status::text = $1)
           AND ($2::text IS NULL OR pr.request_type::text = $2)
         ORDER BY pr.received_at ASC
         LIMIT $3`,
        [parsed.data.status ?? null, parsed.data.requestType ?? null, parsed.data.limit],
      );
      return reply.send({ data: result.rows });
    } catch (error) {
      request.log.error({ err: error }, 'Privacy case queue query failed');
      return reply.code(503).send({ error: { code: 'PRIVACY_UNAVAILABLE', message: 'Privacy case queue is unavailable' } });
    }
  });

  app.get<{ Params: { requestNumber: string } }>('/requests/:requestNumber', {
    preHandler: requirePermission(database, 'privacy.request.read', globalScope),
  }, async (request, reply) => {
    if (!database) return reply.code(503).send({ error: { code: 'PRIVACY_UNAVAILABLE', message: 'Privacy case is unavailable' } });
    const number = z.string().regex(/^PRV-[0-9]{8}-[A-F0-9]{8}$/).safeParse(request.params.requestNumber);
    if (!number.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid privacy request number' } });
    try {
      const record = await database.query(
        `SELECT id, request_number AS "requestNumber", requester_id AS "requesterId",
          request_type AS "requestType", details, status,
          verification_status AS "verificationStatus", received_at AS "receivedAt",
          resolved_at AS "resolvedAt"
         FROM public.privacy_requests WHERE request_number = $1`,
        [number.data],
      );
      if (!record.rows[0]) return reply.code(404).send({ error: { code: 'PRIVACY_REQUEST_NOT_FOUND', message: 'Privacy request not found' } });
      const events = await database.query(
        `SELECT event_type AS "eventType", from_status AS "fromStatus",
          to_status AS "toStatus", actor_id AS "actorId", note,
          created_at AS "createdAt"
         FROM public.privacy_request_events
         WHERE privacy_request_id = $1 ORDER BY created_at ASC`,
        [record.rows[0].id],
      );
      if (!request.identity) return reply.code(401).send({ error: { code: 'UNAUTHENTICATED', message: 'Authentication required' } });
      const actor = await database.query<{ id: string }>(
        "SELECT id FROM public.app_users WHERE auth_issuer = $1 AND auth_subject = $2 AND user_type = 'STAFF' AND status = 'ACTIVE' LIMIT 1",
        [request.identity.issuer, request.identity.subject],
      );
      if (!actor.rows[0]) return reply.code(403).send({ error: { code: 'STAFF_NOT_PROVISIONED', message: 'Staff account is not provisioned' } });
      await database.query(
        `INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, after_json, reason, correlation_id)
         VALUES ($1,'PRIVACY_REQUEST_VIEWED','PRIVACY_REQUEST',$2,$3::jsonb,'Staff accessed a privacy request record',$4)`,
        [actor.rows[0].id, record.rows[0].id, JSON.stringify({ requestNumber: number.data }), request.id],
      );
      return reply.send({ data: { ...record.rows[0], events: events.rows } });
    } catch (error) {
      request.log.error({ err: error }, 'Privacy case detail query failed');
      return reply.code(503).send({ error: { code: 'PRIVACY_UNAVAILABLE', message: 'Privacy case is unavailable' } });
    }
  });
};
