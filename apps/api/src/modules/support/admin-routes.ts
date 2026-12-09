import type { FastifyPluginAsync } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { requirePermission } from '../access/guards.js';

type Options = { database: Pool | null };
const globalScope = () => ({ type: 'GLOBAL' as const });
const statusSchema = z.enum(['OPEN','PENDING_CUSTOMER','PENDING_INTERNAL','RESOLVED','CLOSED']);
const listSchema = z.object({
  status: statusSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export const acknowledgeSchema = z.strictObject({
  message: z.string().trim().min(10).max(1500),
});
export const messageSchema = z.strictObject({
  message: z.string().trim().min(1).max(4000),
  internalNote: z.boolean().default(false),
});
export const statusUpdateSchema = z.strictObject({
  status: statusSchema,
  reason: z.string().trim().min(3).max(500),
});

async function resolveStaff(database: Pool, issuer: string, subject: string): Promise<string | null> {
  const result = await database.query<{ id: string }>(
    "SELECT id FROM public.app_users WHERE auth_issuer = $1 AND auth_subject = $2 AND user_type = 'STAFF' AND status = 'ACTIVE' LIMIT 1",
    [issuer, subject],
  );
  return result.rows[0]?.id ?? null;
}

export const supportAdminRoutes: FastifyPluginAsync<Options> = async (app, { database }) => {
  app.get('/tickets', { preHandler: requirePermission(database, 'support.ticket.read', globalScope) }, async (request, reply) => {
    if (!database) return reply.code(503).send({ error: { code: 'SUPPORT_UNAVAILABLE', message: 'Support queue is unavailable' } });
    const parsed = listSchema.safeParse(request.query);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid support queue filters' } });
    const result = await database.query(
      `SELECT t.id, t.ticket_number AS "ticketNumber", t.customer_id AS "customerId",
        t.order_id AS "orderId", t.subject, t.category, t.priority, t.status,
        t.received_at AS "receivedAt", t.acknowledgement_due_at AS "acknowledgementDueAt",
        t.acknowledged_at AS "acknowledgedAt", t.resolution_due_at AS "resolutionDueAt",
        t.resolved_at AS "resolvedAt", t.first_response_at AS "firstResponseAt",
        (t.acknowledged_at IS NULL AND t.acknowledgement_due_at < now()) AS "acknowledgementOverdue",
        (t.resolved_at IS NULL AND t.resolution_due_at < now()) AS "resolutionOverdue"
       FROM public.support_tickets t
       WHERE ($1::text IS NULL OR t.status = $1)
       ORDER BY
         (t.acknowledged_at IS NULL AND t.acknowledgement_due_at < now()) DESC,
         (t.resolved_at IS NULL AND t.resolution_due_at < now()) DESC,
         CASE t.priority WHEN 'URGENT' THEN 1 WHEN 'HIGH' THEN 2 WHEN 'NORMAL' THEN 3 ELSE 4 END,
         t.acknowledgement_due_at ASC, t.created_at ASC
       LIMIT $2`,
      [parsed.data.status ?? null, parsed.data.limit],
    );
    return reply.send({ data: result.rows });
  });

  app.get<{ Params: { ticketId: string } }>('/tickets/:ticketId',
    { preHandler: requirePermission(database, 'support.ticket.read', globalScope) },
    async (request, reply) => {
      if (!database) return reply.code(503).send({ error: { code: 'SUPPORT_UNAVAILABLE', message: 'Support ticket is unavailable' } });
      const ticketId = z.string().uuid().safeParse(request.params.ticketId);
      if (!ticketId.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid ticket id' } });
      const result = await database.query(
        `SELECT id, ticket_number AS "ticketNumber", customer_id AS "customerId",
          order_id AS "orderId", subject, category, priority, status,
          received_at AS "receivedAt", acknowledgement_due_at AS "acknowledgementDueAt",
          acknowledged_at AS "acknowledgedAt", resolution_due_at AS "resolutionDueAt",
          resolved_at AS "resolvedAt", first_response_at AS "firstResponseAt",
          assigned_to AS "assignedTo", created_at AS "createdAt", updated_at AS "updatedAt"
         FROM public.support_tickets WHERE id = $1`,
        [ticketId.data],
      );
      const ticket = result.rows[0];
      if (!ticket) return reply.code(404).send({ error: { code: 'SUPPORT_TICKET_NOT_FOUND', message: 'Support ticket not found' } });
      const messages = await database.query(
        `SELECT id, sender_id AS "senderId", sender_type AS "senderType",
          body, internal_note AS "internalNote", created_at AS "createdAt"
         FROM public.support_messages WHERE ticket_id = $1 ORDER BY created_at`,
        [ticketId.data],
      );
      return reply.send({ data: { ...ticket, messages: messages.rows } });
    });

  app.post<{ Params: { ticketId: string } }>('/tickets/:ticketId/acknowledge',
    { preHandler: requirePermission(database, 'support.ticket.manage', globalScope) },
    async (request, reply) => {
      if (!database || !request.identity) return reply.code(503).send({ error: { code: 'SUPPORT_UNAVAILABLE', message: 'Support acknowledgement is unavailable' } });
      const ticketId = z.string().uuid().safeParse(request.params.ticketId);
      const parsed = acknowledgeSchema.safeParse(request.body);
      if (!ticketId.success || !parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid acknowledgement request' } });
      const actorId = await resolveStaff(database, request.identity.issuer, request.identity.subject);
      if (!actorId) return reply.code(403).send({ error: { code: 'STAFF_NOT_PROVISIONED', message: 'Support staff account is not provisioned' } });
      const client = await database.connect();
      try {
        await client.query('BEGIN');
        const ticketResult = await client.query<{ id: string; ticket_number: string; status: string; acknowledged_at: Date | null }>(
          'SELECT id, ticket_number, status, acknowledged_at FROM public.support_tickets WHERE id = $1 FOR UPDATE',
          [ticketId.data],
        );
        const ticket = ticketResult.rows[0];
        if (!ticket) {
          await client.query('ROLLBACK');
          return reply.code(404).send({ error: { code: 'SUPPORT_TICKET_NOT_FOUND', message: 'Support ticket not found' } });
        }
        if (ticket.status === 'RESOLVED' || ticket.status === 'CLOSED') {
          await client.query('ROLLBACK');
          return reply.code(409).send({ error: { code: 'SUPPORT_TICKET_CLOSED', message: 'Resolved or closed tickets cannot be acknowledged' } });
        }
        if (ticket.acknowledged_at) {
          await client.query('ROLLBACK');
          return reply.code(409).send({ error: { code: 'SUPPORT_ALREADY_ACKNOWLEDGED', message: 'This ticket has already been acknowledged' } });
        }
        await client.query(
          `INSERT INTO public.support_messages (ticket_id, sender_id, sender_type, body, internal_note)
           VALUES ($1,$2,'STAFF',$3,false)`,
          [ticket.id, actorId, parsed.data.message],
        );
        const updated = await client.query<{ acknowledged_at: Date }>(
          `UPDATE public.support_tickets SET acknowledged_at = now(),
            first_response_at = COALESCE(first_response_at, now()), updated_at = now()
           WHERE id = $1 RETURNING acknowledged_at`,
          [ticket.id],
        );
        await client.query(
          `INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, after_json, reason, correlation_id)
           VALUES ($1,'SUPPORT_TICKET_ACKNOWLEDGED','SUPPORT_TICKET',$2,$3::jsonb,'Grievance acknowledgement recorded',$4)`,
          [actorId, ticket.id, JSON.stringify({ ticketNumber: ticket.ticket_number }), request.id],
        );
        await client.query('COMMIT');
        return reply.send({ data: { ticketId: ticket.id, ticketNumber: ticket.ticket_number,
          acknowledgedAt: updated.rows[0]?.acknowledged_at ?? null } });
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        request.log.error({ err: error }, 'Support ticket acknowledgement failed');
        return reply.code(500).send({ error: { code: 'SUPPORT_ACKNOWLEDGEMENT_FAILED', message: 'Could not acknowledge support ticket' } });
      } finally { client.release(); }
    });

  app.post<{ Params: { ticketId: string } }>('/tickets/:ticketId/messages',
    { preHandler: requirePermission(database, 'support.ticket.manage', globalScope) },
    async (request, reply) => {
      if (!database || !request.identity) return reply.code(503).send({ error: { code: 'SUPPORT_UNAVAILABLE', message: 'Support messaging is unavailable' } });
      const ticketId = z.string().uuid().safeParse(request.params.ticketId);
      const parsed = messageSchema.safeParse(request.body);
      if (!ticketId.success || !parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid support message' } });
      const actorId = await resolveStaff(database, request.identity.issuer, request.identity.subject);
      if (!actorId) return reply.code(403).send({ error: { code: 'STAFF_NOT_PROVISIONED', message: 'Support staff account is not provisioned' } });
      const client = await database.connect();
      try {
        await client.query('BEGIN');
        const ticket = await client.query<{ id: string; status: string }>(
          'SELECT id, status FROM public.support_tickets WHERE id = $1 FOR UPDATE', [ticketId.data],
        );
        if (!ticket.rows[0]) {
          await client.query('ROLLBACK');
          return reply.code(404).send({ error: { code: 'SUPPORT_TICKET_NOT_FOUND', message: 'Support ticket not found' } });
        }
        if (ticket.rows[0].status === 'CLOSED') {
          await client.query('ROLLBACK');
          return reply.code(409).send({ error: { code: 'SUPPORT_TICKET_CLOSED', message: 'Closed tickets cannot receive messages' } });
        }
        const inserted = await client.query<{ id: string; created_at: Date }>(
          `INSERT INTO public.support_messages (ticket_id, sender_id, sender_type, body, internal_note)
           VALUES ($1,$2,'STAFF',$3,$4) RETURNING id, created_at`,
          [ticketId.data, actorId, parsed.data.message, parsed.data.internalNote],
        );
        if (!parsed.data.internalNote) {
          await client.query(
            `UPDATE public.support_tickets SET first_response_at = COALESCE(first_response_at, now()),
              acknowledged_at = COALESCE(acknowledged_at, now()), status = 'PENDING_CUSTOMER', updated_at = now()
             WHERE id = $1`,
            [ticketId.data],
          );
        } else {
          await client.query('UPDATE public.support_tickets SET updated_at = now() WHERE id = $1', [ticketId.data]);
        }
        await client.query(
          `INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, after_json, reason, correlation_id)
           VALUES ($1,'SUPPORT_TICKET_MESSAGE_ADDED','SUPPORT_TICKET',$2,$3::jsonb,'Support staff added a message',$4)`,
          [actorId, ticketId.data, JSON.stringify({ messageId: inserted.rows[0]?.id, internalNote: parsed.data.internalNote }), request.id],
        );
        await client.query('COMMIT');
        return reply.code(201).send({ data: { messageId: inserted.rows[0]?.id, createdAt: inserted.rows[0]?.created_at } });
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        request.log.error({ err: error }, 'Support message creation failed');
        return reply.code(500).send({ error: { code: 'SUPPORT_MESSAGE_CREATE_FAILED', message: 'Could not add support message' } });
      } finally { client.release(); }
    });

  app.patch<{ Params: { ticketId: string } }>('/tickets/:ticketId/status',
    { preHandler: requirePermission(database, 'support.ticket.manage', globalScope) },
    async (request, reply) => {
      if (!database || !request.identity) return reply.code(503).send({ error: { code: 'SUPPORT_UNAVAILABLE', message: 'Support ticket management is unavailable' } });
      const ticketId = z.string().uuid().safeParse(request.params.ticketId);
      const parsed = statusUpdateSchema.safeParse(request.body);
      if (!ticketId.success || !parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid support status update' } });
      const actorId = await resolveStaff(database, request.identity.issuer, request.identity.subject);
      if (!actorId) return reply.code(403).send({ error: { code: 'STAFF_NOT_PROVISIONED', message: 'Support staff account is not provisioned' } });
      const client = await database.connect();
      try {
        await client.query('BEGIN');
        const current = await client.query<{ id: string; status: string; ticket_number: string }>(
          'SELECT id, status, ticket_number FROM public.support_tickets WHERE id = $1 FOR UPDATE', [ticketId.data],
        );
        const ticket = current.rows[0];
        if (!ticket) {
          await client.query('ROLLBACK');
          return reply.code(404).send({ error: { code: 'SUPPORT_TICKET_NOT_FOUND', message: 'Support ticket not found' } });
        }
        const updated = await client.query<{ status: string; resolved_at: Date | null }>(
          `UPDATE public.support_tickets SET status = $2,
            resolved_at = CASE WHEN $2 IN ('RESOLVED','CLOSED') THEN COALESCE(resolved_at, now()) ELSE NULL END,
            updated_at = now()
           WHERE id = $1 RETURNING status, resolved_at`,
          [ticket.id, parsed.data.status],
        );
        await client.query(
          `INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, before_json, after_json, reason, correlation_id)
           VALUES ($1,'SUPPORT_TICKET_STATUS_CHANGED','SUPPORT_TICKET',$2,$3::jsonb,$4::jsonb,$5,$6)`,
          [actorId, ticket.id, JSON.stringify({ status: ticket.status }),
            JSON.stringify({ status: updated.rows[0]?.status, resolvedAt: updated.rows[0]?.resolved_at }),
            parsed.data.reason, request.id],
        );
        await client.query('COMMIT');
        return reply.send({ data: { ticketId: ticket.id, ticketNumber: ticket.ticket_number,
          status: updated.rows[0]?.status, resolvedAt: updated.rows[0]?.resolved_at } });
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        request.log.error({ err: error }, 'Support ticket status update failed');
        return reply.code(500).send({ error: { code: 'SUPPORT_STATUS_UPDATE_FAILED', message: 'Could not update support ticket' } });
      } finally { client.release(); }
    });
};
