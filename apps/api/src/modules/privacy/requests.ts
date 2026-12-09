import { randomUUID } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { requireIdentity } from '../identity/oidc.js';

type Options = { database: Pool | null };
const createRequestSchema = z.strictObject({
  requestType: z.enum(['ACCESS','CORRECTION','ERASURE','CONSENT_WITHDRAWAL','GRIEVANCE','NOMINATION']),
  details: z.string().trim().max(2000).optional(),
});

export const privacyRequestRoutes: FastifyPluginAsync<Options> = async (app, { database }) => {
  app.addHook('preHandler', requireIdentity);
  app.get('/', async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'PRIVACY_REQUESTS_UNAVAILABLE', message: 'Privacy requests are temporarily unavailable' } });
    const customer = await database.query<{ id: string }>(
      "SELECT id FROM public.app_users WHERE auth_issuer = $1 AND auth_subject = $2 AND user_type = 'CUSTOMER' AND status = 'ACTIVE' LIMIT 1",
      [request.identity.issuer, request.identity.subject],
    );
    if (!customer.rows[0]) return reply.code(403).send({ error: { code: 'CUSTOMER_NOT_PROVISIONED', message: 'Customer account is not provisioned' } });
    const requests = await database.query(
      `SELECT request_number AS "requestNumber", request_type AS "requestType", status,
        verification_status AS "verificationStatus", received_at AS "receivedAt", resolved_at AS "resolvedAt"
       FROM public.privacy_requests WHERE requester_id = $1 ORDER BY received_at DESC LIMIT 50`,
      [customer.rows[0].id],
    );
    return reply.send({ data: requests.rows });
  });
  app.post('/', async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'PRIVACY_REQUESTS_UNAVAILABLE', message: 'Privacy requests are temporarily unavailable' } });
    const parsed = createRequestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid privacy request' } });
    const client = await database.connect();
    try {
      await client.query('BEGIN');
      const customer = await client.query<{ id: string }>(
        "SELECT id FROM public.app_users WHERE auth_issuer = $1 AND auth_subject = $2 AND user_type = 'CUSTOMER' AND status = 'ACTIVE' LIMIT 1 FOR SHARE",
        [request.identity.issuer, request.identity.subject],
      );
      if (!customer.rows[0]) { await client.query('ROLLBACK'); return reply.code(403).send({ error: { code: 'CUSTOMER_NOT_PROVISIONED', message: 'Customer account is not provisioned' } }); }
      const requestNumber = `PRV-${new Date().toISOString().slice(0,10).replaceAll('-','')}-${randomUUID().slice(0,8).toUpperCase()}`;
      const created = await client.query(
        `INSERT INTO public.privacy_requests (request_number, requester_id, request_type, details)
         VALUES ($1, $2, $3, $4) RETURNING request_number AS "requestNumber", request_type AS "requestType", status, received_at AS "receivedAt"`,
        [requestNumber, customer.rows[0].id, parsed.data.requestType, parsed.data.details ?? null],
      );
      const record = created.rows[0];
      await client.query(
        "INSERT INTO public.privacy_request_events (privacy_request_id, event_type, to_status, actor_id, note) SELECT id, 'REQUEST_CREATED', 'RECEIVED', $2, 'Customer submitted request' FROM public.privacy_requests WHERE request_number = $1",
        [requestNumber, customer.rows[0].id],
      );
      await client.query('COMMIT');
      return reply.code(201).send({ data: record });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      request.log.error({ err: error }, 'Failed to create privacy request');
      return reply.code(503).send({ error: { code: 'PRIVACY_REQUESTS_UNAVAILABLE', message: 'Privacy requests are temporarily unavailable' } });
    } finally { client.release(); }
  });
};
