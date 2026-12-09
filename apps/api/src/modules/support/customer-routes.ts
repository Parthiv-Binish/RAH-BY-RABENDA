import { randomBytes } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { requireIdentity } from '../identity/oidc.js';
import { claimIdempotency, completeIdempotency, IdempotencyConflictError } from '../checkout/idempotency.js';

type Options = { database: Pool | null };
export const createTicketSchema = z.strictObject({
  subject: z.string().trim().min(5).max(160),
  category: z.enum(['ORDER','PAYMENT','DELIVERY','RETURN','PRODUCT','PRIVACY','ACCOUNT','OTHER']).default('OTHER'),
  orderId: z.string().uuid().optional(),
  message: z.string().trim().min(10).max(4000),
});
const idSchema = z.string().uuid();
const listSchema = z.object({ limit: z.coerce.number().int().min(1).max(50).default(20) });

async function resolveCustomer(database: Pool, issuer: string, subject: string): Promise<string | null> {
  const result = await database.query<{ id: string }>(
    "SELECT id FROM public.app_users WHERE auth_issuer = $1 AND auth_subject = $2 AND user_type = 'CUSTOMER' AND status = 'ACTIVE' LIMIT 1",
    [issuer, subject],
  );
  return result.rows[0]?.id ?? null;
}

export const customerSupportRoutes: FastifyPluginAsync<Options> = async (app, { database }) => {
  app.addHook('preHandler', requireIdentity);

  app.post('/tickets', async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'SUPPORT_UNAVAILABLE', message: 'Customer support is unavailable' } });
    const parsed = createTicketSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid support request', fields: parsed.error.flatten().fieldErrors } });
    const header = request.headers['idempotency-key'];
    const idempotencyKey = Array.isArray(header) ? header[0] : header;
    if (!idempotencyKey || !/^[A-Za-z0-9._:-]{8,128}$/.test(idempotencyKey)) {
      return reply.code(400).send({ error: { code: 'IDEMPOTENCY_KEY_REQUIRED', message: 'A valid Idempotency-Key header is required' } });
    }
    const customerId = await resolveCustomer(database, request.identity.issuer, request.identity.subject);
    if (!customerId) return reply.code(403).send({ error: { code: 'CUSTOMER_NOT_PROVISIONED', message: 'Customer account is not provisioned' } });

    const client = await database.connect();
    try {
      await client.query('BEGIN');
      const idempotency = await claimIdempotency(client, `support:create:${customerId}`, idempotencyKey, parsed.data);
      if (idempotency.replay) {
        const stored = idempotency.body as { data?: { id?: string } };
        const ticketId = stored.data?.id;
        if (!ticketId) throw new Error('Stored support idempotency response is invalid');
        const complaint = await client.query<{ subject: string; message: string }>(
          `SELECT t.subject, m.body AS message
           FROM public.support_tickets t
           JOIN public.support_messages m ON m.ticket_id = t.id
           WHERE t.id = $1 AND t.customer_id = $2 AND m.sender_type = 'CUSTOMER' AND m.internal_note = false
           ORDER BY m.created_at LIMIT 1`,
          [ticketId, customerId],
        );
        if (!complaint.rows[0]) throw new Error('Stored support complaint copy is unavailable');
        await client.query('COMMIT');
        return reply.code(idempotency.status).send({
          ...stored,
          data: { ...stored.data, subject: complaint.rows[0].subject, complaintCopy: { subject: complaint.rows[0].subject, message: complaint.rows[0].message } },
        });
      }
      if (parsed.data.orderId) {
        const order = await client.query(
          'SELECT id FROM public.orders WHERE id = $1 AND customer_id = $2',
          [parsed.data.orderId, customerId],
        );
        if (!order.rows[0]) {
          await client.query('ROLLBACK');
          return reply.code(404).send({ error: { code: 'ORDER_NOT_FOUND', message: 'Related order was not found' } });
        }
      }
      const ticketNumber = `RAH-${new Date().toISOString().slice(0,10).replace(/-/g,'')}-${randomBytes(3).toString('hex').toUpperCase()}`;
      const created = await client.query<{ id: string; received_at: Date; acknowledgement_due_at: Date; resolution_due_at: Date }>(
        `INSERT INTO public.support_tickets
          (ticket_number, customer_id, order_id, subject, category, priority)
         VALUES ($1,$2,$3,$4,$5,'NORMAL')
         RETURNING id, received_at, acknowledgement_due_at, resolution_due_at`,
        [ticketNumber, customerId, parsed.data.orderId ?? null, parsed.data.subject, parsed.data.category],
      );
      const ticket = created.rows[0];
      if (!ticket) throw new Error('Support ticket insert returned no row');
      await client.query(
        `INSERT INTO public.support_messages (ticket_id, sender_id, sender_type, body, internal_note)
         VALUES ($1,$2,'CUSTOMER',$3,false)`,
        [ticket.id, customerId, parsed.data.message],
      );
      await client.query(
        `INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, after_json, reason, correlation_id)
         VALUES ($1,'CUSTOMER_SUPPORT_TICKET_CREATED','SUPPORT_TICKET',$2,$3::jsonb,'Customer submitted a support/grievance ticket',$4)`,
        [customerId, ticket.id, JSON.stringify({ ticketNumber, category: parsed.data.category, relatedOrder: Boolean(parsed.data.orderId) }), request.id],
      );
      const responseBody = { data: {
        id: ticket.id, ticketNumber, category: parsed.data.category,
        status: 'OPEN', receivedAt: ticket.received_at,
        acknowledgementDueAt: ticket.acknowledgement_due_at,
        resolutionDueAt: ticket.resolution_due_at,
        complaintCopy: { subject: parsed.data.subject, message: parsed.data.message },
      } };
      await client.query(
        'UPDATE public.support_tickets SET customer_copy_provided_at = now() WHERE id = $1',
        [ticket.id],
      );
      const replayBody = { data: {
        id: ticket.id, ticketNumber, subject: parsed.data.subject, category: parsed.data.category,
        status: 'OPEN', receivedAt: ticket.received_at,
        acknowledgementDueAt: ticket.acknowledgement_due_at,
        resolutionDueAt: ticket.resolution_due_at,
      } };
      await completeIdempotency(client, idempotency.recordId, 201, replayBody);
      await client.query('COMMIT');
      return reply.code(201).send(responseBody);
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      if (error instanceof IdempotencyConflictError) return reply.code(409).send({ error: { code: 'IDEMPOTENCY_CONFLICT', message: error.message } });
      if ((error as { code?: string }).code === '23505') return reply.code(409).send({ error: { code: 'SUPPORT_TICKET_CONFLICT', message: 'A conflicting support request already exists' } });
      request.log.error({ err: error }, 'Customer support ticket creation failed');
      return reply.code(500).send({ error: { code: 'SUPPORT_TICKET_CREATE_FAILED', message: 'Could not submit support request' } });
    } finally { client.release(); }
  });

  app.get('/tickets', async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'SUPPORT_UNAVAILABLE', message: 'Customer support is unavailable' } });
    const parsed = listSchema.safeParse(request.query);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid support ticket query' } });
    const customerId = await resolveCustomer(database, request.identity.issuer, request.identity.subject);
    if (!customerId) return reply.code(403).send({ error: { code: 'CUSTOMER_NOT_PROVISIONED', message: 'Customer account is not provisioned' } });
    const result = await database.query(
      `SELECT id, ticket_number AS "ticketNumber", subject, category, priority, status,
        received_at AS "receivedAt", acknowledgement_due_at AS "acknowledgementDueAt",
        acknowledged_at AS "acknowledgedAt", resolution_due_at AS "resolutionDueAt",
        resolved_at AS "resolvedAt", created_at AS "createdAt", updated_at AS "updatedAt"
       FROM public.support_tickets
       WHERE customer_id = $1
       ORDER BY created_at DESC LIMIT $2`,
      [customerId, parsed.data.limit],
    );
    return reply.send({ data: result.rows });
  });

  app.get<{ Params: { ticketId: string } }>('/tickets/:ticketId', async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'SUPPORT_UNAVAILABLE', message: 'Customer support is unavailable' } });
    const ticketId = idSchema.safeParse(request.params.ticketId);
    if (!ticketId.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid ticket id' } });
    const customerId = await resolveCustomer(database, request.identity.issuer, request.identity.subject);
    if (!customerId) return reply.code(403).send({ error: { code: 'CUSTOMER_NOT_PROVISIONED', message: 'Customer account is not provisioned' } });
    const result = await database.query(
      `SELECT id, ticket_number AS "ticketNumber", subject, category, priority, status,
        received_at AS "receivedAt", acknowledgement_due_at AS "acknowledgementDueAt",
        acknowledged_at AS "acknowledgedAt", resolution_due_at AS "resolutionDueAt",
        resolved_at AS "resolvedAt", created_at AS "createdAt", updated_at AS "updatedAt"
       FROM public.support_tickets WHERE id = $1 AND customer_id = $2`,
      [ticketId.data, customerId],
    );
    const ticket = result.rows[0];
    if (!ticket) return reply.code(404).send({ error: { code: 'SUPPORT_TICKET_NOT_FOUND', message: 'Support ticket not found' } });
    const messages = await database.query(
      `SELECT id, sender_type AS "senderType", body, created_at AS "createdAt"
       FROM public.support_messages
       WHERE ticket_id = $1 AND internal_note = false
       ORDER BY created_at`,
      [ticketId.data],
    );
    return reply.send({ data: { ...ticket, messages: messages.rows } });
  });
};
