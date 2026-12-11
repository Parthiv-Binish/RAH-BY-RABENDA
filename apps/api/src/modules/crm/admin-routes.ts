import type { FastifyPluginAsync } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { requirePermission } from '../access/guards.js';

type Options = { database: Pool | null };
const globalScope = () => ({ type: 'GLOBAL' as const });
const listSchema = z.strictObject({ q: z.string().trim().max(80).optional(), limit: z.coerce.number().int().min(1).max(100).default(50), offset: z.coerce.number().int().min(0).max(100000).default(0) });
const noteSchema = z.strictObject({ note: z.string().trim().min(3).max(2000) });
const uuidSchema = z.string().uuid();

async function staffActor(database: Pool, issuer: string, subject: string): Promise<string | null> {
  const result = await database.query<{ id: string }>("SELECT id FROM public.app_users WHERE auth_issuer=$1 AND auth_subject=$2 AND user_type='STAFF' AND status='ACTIVE' LIMIT 1", [issuer, subject]);
  return result.rows[0]?.id ?? null;
}

export const crmAdminRoutes: FastifyPluginAsync<Options> = async (app, { database }) => {
  app.get('/customers', { preHandler: requirePermission(database, 'crm.customer.read', globalScope) }, async (request, reply) => {
    if (!database) return reply.code(503).send({ error: { code: 'CRM_UNAVAILABLE', message: 'Customer directory is unavailable' } });
    const parsed = listSchema.safeParse(request.query);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid customer filters' } });
    const result = await database.query(
      `SELECT u.id,u.status,u.created_at AS "createdAt",
       (SELECT count(*)::int FROM public.orders o WHERE o.customer_id=u.id) AS "orderCount",
       (SELECT COALESCE(sum(o.grand_total_minor),0)::text FROM public.orders o WHERE o.customer_id=u.id AND o.payment_status IN ('CAPTURED','PARTIALLY_REFUNDED','REFUNDED')) AS "capturedSpendMinor",
       (SELECT count(*)::int FROM public.support_tickets t WHERE t.customer_id=u.id) AS "ticketCount",
       (SELECT count(*)::int FROM public.crm_notes n WHERE n.customer_id=u.id) AS "noteCount"
       FROM public.app_users u WHERE u.user_type='CUSTOMER'
       AND ($1::text IS NULL OR u.id::text ILIKE '%' || $1 || '%')
       ORDER BY u.created_at DESC,u.id LIMIT $2 OFFSET $3`,
      [parsed.data.q || null, parsed.data.limit, parsed.data.offset],
    );
    return reply.send({ data: result.rows });
  });

  app.get<{ Params: { customerId: string } }>('/customers/:customerId', { preHandler: requirePermission(database, 'crm.customer.read', globalScope) }, async (request, reply) => {
    if (!database) return reply.code(503).send({ error: { code: 'CRM_UNAVAILABLE', message: 'Customer profile is unavailable' } });
    const id = uuidSchema.safeParse(request.params.customerId);
    if (!id.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid customer ID' } });
    const customer = await database.query(
      `SELECT u.id,u.status,u.created_at AS "createdAt",
       (SELECT count(*)::int FROM public.orders o WHERE o.customer_id=u.id) AS "orderCount",
       (SELECT COALESCE(sum(o.grand_total_minor),0)::text FROM public.orders o WHERE o.customer_id=u.id AND o.payment_status IN ('CAPTURED','PARTIALLY_REFUNDED','REFUNDED')) AS "capturedSpendMinor",
       (SELECT count(*)::int FROM public.support_tickets t WHERE t.customer_id=u.id) AS "ticketCount"
       FROM public.app_users u WHERE u.id=$1 AND u.user_type='CUSTOMER'`, [id.data]);
    if (!customer.rows[0]) return reply.code(404).send({ error: { code: 'CUSTOMER_NOT_FOUND', message: 'Customer not found' } });
    const [orders,tickets,tags,notes,consent] = await Promise.all([
      database.query(`SELECT id,order_number AS "orderNumber",order_status AS "orderStatus",payment_status AS "paymentStatus",grand_total_minor::text AS "totalMinor",created_at AS "createdAt" FROM public.orders WHERE customer_id=$1 ORDER BY created_at DESC LIMIT 20`,[id.data]),
      database.query(`SELECT id,ticket_number AS "ticketNumber",subject,priority,status,created_at AS "createdAt" FROM public.support_tickets WHERE customer_id=$1 ORDER BY created_at DESC LIMIT 20`,[id.data]),
      database.query(`SELECT t.id,t.code,t.label,m.assigned_at AS "assignedAt" FROM public.customer_tag_map m JOIN public.customer_tags t ON t.id=m.tag_id WHERE m.customer_id=$1 AND t.active=true ORDER BY t.label`,[id.data]),
      database.query(`SELECT n.id,n.note,n.created_at AS "createdAt",sp.employee_code AS "authorEmployeeCode" FROM public.crm_notes n LEFT JOIN public.staff_profiles sp ON sp.user_id=n.author_id WHERE n.customer_id=$1 AND n.visibility='STAFF_ONLY' ORDER BY n.created_at DESC LIMIT 50`,[id.data]),
      database.query(`SELECT DISTINCT ON (purpose,channel) purpose,channel,decision,policy_version AS "policyVersion",created_at AS "recordedAt" FROM public.consent_events WHERE user_id=$1 ORDER BY purpose,channel,created_at DESC,id DESC`,[id.data]),
    ]);
    return reply.send({ data: { ...customer.rows[0],orders:orders.rows,tickets:tickets.rows,tags:tags.rows,notes:notes.rows,consent:consent.rows } });
  });

  app.post<{ Params: { customerId: string } }>('/customers/:customerId/notes', { preHandler: requirePermission(database, 'crm.customer.note', globalScope) }, async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'CRM_UNAVAILABLE', message: 'Customer notes are unavailable' } });
    const id = uuidSchema.safeParse(request.params.customerId);
    const parsed = noteSchema.safeParse(request.body);
    if (!id.success || !parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid customer note' } });
    const actorId = await staffActor(database, request.identity.issuer, request.identity.subject);
    if (!actorId) return reply.code(403).send({ error: { code: 'STAFF_NOT_PROVISIONED', message: 'Staff account is not provisioned' } });
    const client = await database.connect();
    try {
      await client.query('BEGIN');
      const customer = await client.query("SELECT id FROM public.app_users WHERE id=$1 AND user_type='CUSTOMER' AND status='ACTIVE' FOR SHARE",[id.data]);
      if (!customer.rows[0]) { await client.query('ROLLBACK'); return reply.code(404).send({ error: { code: 'CUSTOMER_NOT_FOUND', message: 'Active customer not found' } }); }
      const inserted = await client.query<{ id:string; created_at:Date }>("INSERT INTO public.crm_notes(customer_id,author_id,note,visibility) VALUES($1,$2,$3,'STAFF_ONLY') RETURNING id,created_at",[id.data,actorId,parsed.data.note]);
      await client.query("INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,after_json,reason,correlation_id) VALUES($1,'CRM_NOTE_CREATED','CUSTOMER',$2,$3::jsonb,'Staff-only CRM note added',$4)",[actorId,id.data,JSON.stringify({noteId:inserted.rows[0]?.id,visibility:'STAFF_ONLY'}),request.id]);
      await client.query('COMMIT');
      return reply.code(201).send({ data:{id:inserted.rows[0]?.id,createdAt:inserted.rows[0]?.created_at,visibility:'STAFF_ONLY'} });
    } catch (error) {
      await client.query('ROLLBACK').catch(()=>undefined);
      request.log.error({err:error},'CRM note creation failed');
      return reply.code(500).send({error:{code:'CRM_NOTE_FAILED',message:'Could not create customer note'}});
    } finally { client.release(); }
  });
};
