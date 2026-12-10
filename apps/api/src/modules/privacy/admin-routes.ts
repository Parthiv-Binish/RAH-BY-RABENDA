import type { FastifyPluginAsync } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import { z } from 'zod';
import { requirePermission } from '../access/guards.js';
import { privacyCaseTransitionBlocker, type PrivacyRequestStatus, type PrivacyRequestType } from './case-policy.js';

type Options = { database: Pool | null };
const globalScope = () => ({ type: 'GLOBAL' as const });
const requestNumberSchema = z.string().regex(/^PRV-[0-9]{8}-[A-F0-9]{8}$/);
const assignSchema = z.strictObject({ assignedTo: z.string().uuid().nullable(), note: z.string().trim().min(3).max(500) });
const verifySchema = z.strictObject({ verificationStatus: z.enum(['VERIFIED','FAILED']), note: z.string().trim().min(5).max(500) });
export const deletionJobPreviewSchema = z.strictObject({
  jobType: z.enum(['DELETE','ANONYMIZE','PROCESSOR_PROPAGATION']),
  note: z.string().trim().min(10).max(500),
});
const statusSchema = z.strictObject({ status: z.enum(['IN_PROGRESS','COMPLETED','REJECTED','CANCELLED']), resolutionNote: z.string().trim().min(10).max(2000) });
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
          pr.status, pr.verification_status AS "verificationStatus", pr.assigned_to AS "assignedTo", pr.due_at AS "dueAt",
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
          request_type AS "requestType", details, status, assigned_to AS "assignedTo", due_at AS "dueAt",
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

  app.get('/staff', {
    preHandler: requirePermission(database, 'privacy.request.manage', globalScope),
  }, async (_request, reply) => {
    if (!database) return reply.code(503).send({ error: { code: 'PRIVACY_UNAVAILABLE', message: 'Staff directory is unavailable' } });
    try {
      const result = await database.query(
        `SELECT u.id, sp.employee_code AS "employeeCode", sp.department, sp.job_title AS "jobTitle"
         FROM public.app_users u
         JOIN public.staff_profiles sp ON sp.user_id = u.id AND sp.status = 'ACTIVE'
         WHERE u.user_type = 'STAFF' AND u.status = 'ACTIVE'
         ORDER BY sp.employee_code LIMIT 200`,
      );
      return reply.send({ data: result.rows });
    } catch (error) {
      reply.log.error({ err: error }, 'Privacy case assignee directory query failed');
      return reply.code(503).send({ error: { code: 'PRIVACY_UNAVAILABLE', message: 'Staff directory is unavailable' } });
    }
  });

  app.get<{ Params: { requestNumber: string } }>('/requests/:requestNumber/deletion-jobs', {
    preHandler: requirePermission(database, 'privacy.request.read', globalScope),
  }, async (request, reply) => {
    if (!database) return reply.code(503).send({ error: { code: 'PRIVACY_UNAVAILABLE', message: 'Deletion job history is unavailable' } });
    const number = requestNumberSchema.safeParse(request.params.requestNumber);
    if (!number.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid privacy request number' } });
    const result = await database.query(
      'SELECT j.id, j.job_type AS "jobType", j.status, j.dry_run AS "dryRun", j.result_summary AS "resultSummary", j.created_at AS "createdAt", j.completed_at AS "completedAt" FROM public.data_deletion_jobs j JOIN public.privacy_requests pr ON pr.id = j.privacy_request_id WHERE pr.request_number = $1 ORDER BY j.created_at DESC LIMIT 50',
      [number.data]);
    return reply.send({ data: result.rows });
  });

  app.post<{ Params: { requestNumber: string } }>('/requests/:requestNumber/deletion-jobs/preview', {
    preHandler: requirePermission(database, 'privacy.request.manage', globalScope),
  }, async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'PRIVACY_UNAVAILABLE', message: 'Deletion preview is unavailable' } });
    const number = requestNumberSchema.safeParse(request.params.requestNumber);
    const parsed = deletionJobPreviewSchema.safeParse(request.body);
    if (!number.success || !parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid deletion preview request' } });
    const client = await database.connect();
    try {
      await client.query('BEGIN');
      const actor = await client.query<{ id: string }>("SELECT id FROM public.app_users WHERE auth_issuer = $1 AND auth_subject = $2 AND user_type = 'STAFF' AND status = 'ACTIVE' FOR SHARE", [request.identity.issuer, request.identity.subject]);
      if (!actor.rows[0]) { await client.query('ROLLBACK'); return reply.code(403).send({ error: { code: 'STAFF_NOT_PROVISIONED', message: 'Staff account is not provisioned' } }); }
      const record = await client.query<{ id: string; requester_id: string; request_type: string; status: string; verification_status: string; assigned_to: string | null }>(
        'SELECT id, requester_id, request_type, status, verification_status, assigned_to FROM public.privacy_requests WHERE request_number = $1 FOR UPDATE', [number.data]);
      const item = record.rows[0];
      if (!item) { await client.query('ROLLBACK'); return reply.code(404).send({ error: { code: 'PRIVACY_REQUEST_NOT_FOUND', message: 'Privacy request not found' } }); }
      if (item.request_type !== 'ERASURE' || item.status !== 'IN_PROGRESS' || item.verification_status !== 'VERIFIED' || !item.assigned_to) {
        await client.query('ROLLBACK'); return reply.code(409).send({ error: { code: 'ERASURE_PRECONDITIONS_NOT_MET', message: 'A verified, assigned erasure case must be in progress before a deletion preview can be created' } });
      }
      const inserted = await client.query<{ id: string }>(
        "INSERT INTO public.data_deletion_jobs (requester_id, privacy_request_id, job_type, status, dry_run, result_summary) VALUES ($1,$2,$3,'PENDING',true,$4::jsonb) RETURNING id",
        [item.requester_id, item.id, parsed.data.jobType, JSON.stringify({ previewOnly: true, executionAllowed: false, note: parsed.data.note, policyEvaluation: 'NOT_PERFORMED' })]);
      const jobId = inserted.rows[0]?.id;
      if (!jobId) throw new Error('Deletion preview insert returned no id');
      await client.query("INSERT INTO public.privacy_request_events (privacy_request_id, event_type, from_status, to_status, actor_id, note) VALUES ($1,'DELETION_PREVIEW_CREATED',$2,$2,$3,$4)", [item.id, item.status, actor.rows[0].id, parsed.data.jobType + ': dry-run preview only. ' + parsed.data.note]);
      await client.query("INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, after_json, reason, correlation_id) VALUES ($1,'PRIVACY_DELETION_PREVIEW_CREATED','DATA_DELETION_JOB',$2,$3::jsonb,$4,$5)", [actor.rows[0].id, jobId, JSON.stringify({ privacyRequestId: item.id, jobType: parsed.data.jobType, dryRun: true, executionAllowed: false }), parsed.data.note, request.id]);
      await client.query('COMMIT');
      return reply.code(201).send({ data: { jobId, jobType: parsed.data.jobType, status: 'PENDING', dryRun: true, executionAllowed: false } });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined); request.log.error({ err: error }, 'Privacy deletion preview creation failed');
      return reply.code(503).send({ error: { code: 'PRIVACY_DELETION_PREVIEW_FAILED', message: 'Could not create deletion preview' } });
    } finally { client.release(); }
  });
  async function getStaffActor(client: PoolClient, issuer: string, subject: string): Promise<string> {
    const actor = await client.query<{ id: string }>(
      "SELECT id FROM public.app_users WHERE auth_issuer = $1 AND auth_subject = $2 AND user_type = 'STAFF' AND status = 'ACTIVE' LIMIT 1",
      [issuer, subject],
    );
    if (!actor.rows[0]) throw new Error('Staff account is not provisioned');
    return actor.rows[0].id;
  }

  async function appendCaseEvent(client: PoolClient, requestId: string, eventType: string, fromStatus: string, toStatus: string, actorId: string, note: string) {
    await client.query(
      "INSERT INTO public.privacy_request_events (privacy_request_id, event_type, from_status, to_status, actor_id, note) VALUES ($1,$2,$3,$4,$5,$6)",
      [requestId, eventType, fromStatus, toStatus, actorId, note],
    );
  }

  async function appendCaseAudit(client: PoolClient, actorId: string, action: string, requestId: string, before: Record<string, unknown>, after: Record<string, unknown>, reason: string, correlationId: string) {
    await client.query(
      "INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, before_json, after_json, reason, correlation_id) VALUES ($1,$2,'PRIVACY_REQUEST',$3,$4::jsonb,$5::jsonb,$6,$7)",
      [actorId, action, requestId, JSON.stringify(before), JSON.stringify(after), reason, correlationId],
    );
  }

  app.post<{ Params: { requestNumber: string } }>('/requests/:requestNumber/assign', {
    preHandler: requirePermission(database, 'privacy.request.manage', globalScope),
  }, async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'PRIVACY_UNAVAILABLE', message: 'Privacy case workflow is unavailable' } });
    const number = requestNumberSchema.safeParse(request.params.requestNumber);
    const parsed = assignSchema.safeParse(request.body);
    if (!number.success || !parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid assignment request' } });
    const client = await database.connect();
    try {
      await client.query('BEGIN');
      const actorId = await getStaffActor(client, request.identity.issuer, request.identity.subject);
      const record = await client.query<{ id: string; status: string; assignedTo: string | null }>(
        'SELECT id, status, assigned_to AS "assignedTo" FROM public.privacy_requests WHERE request_number = $1 FOR UPDATE',
        [number.data],
      );
      if (!record.rows[0]) { await client.query('ROLLBACK'); return reply.code(404).send({ error: { code: 'PRIVACY_REQUEST_NOT_FOUND', message: 'Privacy request not found' } }); }
      if (['COMPLETED','REJECTED','CANCELLED'].includes(record.rows[0].status)) {
        await client.query('ROLLBACK');
        return reply.code(409).send({ error: { code: 'PRIVACY_CASE_CLOSED', message: 'A closed privacy case cannot be reassigned' } });
      }
      if (parsed.data.assignedTo) {
        const assignee = await client.query(
          "SELECT id FROM public.app_users WHERE id = $1 AND user_type = 'STAFF' AND status = 'ACTIVE' FOR SHARE",
          [parsed.data.assignedTo],
        );
        if (!assignee.rows[0]) { await client.query('ROLLBACK'); return reply.code(422).send({ error: { code: 'PRIVACY_ASSIGNEE_INVALID', message: 'Choose an active staff account' } }); }
      }
      await client.query('UPDATE public.privacy_requests SET assigned_to = $1 WHERE id = $2', [parsed.data.assignedTo, record.rows[0].id]);
      await appendCaseEvent(client, record.rows[0].id, parsed.data.assignedTo ? 'ASSIGNED' : 'UNASSIGNED', record.rows[0].status, record.rows[0].status, actorId, parsed.data.note);
      await appendCaseAudit(client, actorId, 'PRIVACY_REQUEST_ASSIGNED', record.rows[0].id,
        { assignedTo: record.rows[0].assignedTo }, { assignedTo: parsed.data.assignedTo }, parsed.data.note, request.id);
      await client.query('COMMIT');
      return reply.send({ data: { requestNumber: number.data, assignedTo: parsed.data.assignedTo } });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      request.log.error({ err: error }, 'Privacy case assignment failed');
      return reply.code(503).send({ error: { code: 'PRIVACY_WORKFLOW_FAILED', message: 'Could not assign privacy case' } });
    } finally { client.release(); }
  });

  app.post<{ Params: { requestNumber: string } }>('/requests/:requestNumber/verify', {
    preHandler: requirePermission(database, 'privacy.request.manage', globalScope),
  }, async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'PRIVACY_UNAVAILABLE', message: 'Privacy case workflow is unavailable' } });
    const number = requestNumberSchema.safeParse(request.params.requestNumber);
    const parsed = verifySchema.safeParse(request.body);
    if (!number.success || !parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid verification update' } });
    const client = await database.connect();
    try {
      await client.query('BEGIN');
      const actorId = await getStaffActor(client, request.identity.issuer, request.identity.subject);
      const record = await client.query<{ id: string; status: string; verificationStatus: string }>(
        'SELECT id, status, verification_status AS "verificationStatus" FROM public.privacy_requests WHERE request_number = $1 FOR UPDATE',
        [number.data],
      );
      if (!record.rows[0]) { await client.query('ROLLBACK'); return reply.code(404).send({ error: { code: 'PRIVACY_REQUEST_NOT_FOUND', message: 'Privacy request not found' } }); }
      if (['COMPLETED','REJECTED','CANCELLED'].includes(record.rows[0].status)) {
        await client.query('ROLLBACK');
        return reply.code(409).send({ error: { code: 'PRIVACY_CASE_CLOSED', message: 'A closed privacy case cannot be re-verified' } });
      }
      await client.query('UPDATE public.privacy_requests SET verification_status = $1 WHERE id = $2', [parsed.data.verificationStatus, record.rows[0].id]);
      await appendCaseEvent(client, record.rows[0].id, 'VERIFICATION_UPDATED', record.rows[0].status, record.rows[0].status, actorId,
        parsed.data.verificationStatus + ': ' + parsed.data.note);
      await appendCaseAudit(client, actorId, 'PRIVACY_REQUEST_VERIFIED', record.rows[0].id,
        { verificationStatus: record.rows[0].verificationStatus }, { verificationStatus: parsed.data.verificationStatus }, parsed.data.note, request.id);
      await client.query('COMMIT');
      return reply.send({ data: { requestNumber: number.data, verificationStatus: parsed.data.verificationStatus } });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      request.log.error({ err: error }, 'Privacy case verification failed');
      return reply.code(503).send({ error: { code: 'PRIVACY_WORKFLOW_FAILED', message: 'Could not update privacy verification' } });
    } finally { client.release(); }
  });

  app.post<{ Params: { requestNumber: string } }>('/requests/:requestNumber/status', {
    preHandler: requirePermission(database, 'privacy.request.manage', globalScope),
  }, async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'PRIVACY_UNAVAILABLE', message: 'Privacy case workflow is unavailable' } });
    const number = requestNumberSchema.safeParse(request.params.requestNumber);
    const parsed = statusSchema.safeParse(request.body);
    if (!number.success || !parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid privacy case status update' } });
    const client = await database.connect();
    try {
      await client.query('BEGIN');
      const actorId = await getStaffActor(client, request.identity.issuer, request.identity.subject);
      const record = await client.query<{
        id: string; status: PrivacyRequestStatus; requestType: PrivacyRequestType;
        verificationStatus: 'PENDING' | 'VERIFIED' | 'FAILED' | 'NOT_REQUIRED'; assignedTo: string | null;
      }>(
        'SELECT id, status, request_type AS "requestType", verification_status AS "verificationStatus", assigned_to AS "assignedTo" FROM public.privacy_requests WHERE request_number = $1 FOR UPDATE',
        [number.data],
      );
      if (!record.rows[0]) { await client.query('ROLLBACK'); return reply.code(404).send({ error: { code: 'PRIVACY_REQUEST_NOT_FOUND', message: 'Privacy request not found' } }); }
      let hasCompletedDeletionJob = false;
      if (record.rows[0].requestType === 'ERASURE' && parsed.data.status === 'COMPLETED') {
        const job = await client.query(
          "SELECT id FROM public.data_deletion_jobs WHERE privacy_request_id = $1 AND status = 'COMPLETED' AND dry_run = false LIMIT 1",
          [record.rows[0].id],
        );
        hasCompletedDeletionJob = Boolean(job.rows[0]);
      }
      const blocker = privacyCaseTransitionBlocker({
        requestType: record.rows[0].requestType, currentStatus: record.rows[0].status,
        nextStatus: parsed.data.status, verificationStatus: record.rows[0].verificationStatus,
        assignedTo: record.rows[0].assignedTo, hasCompletedDeletionJob,
      });
      if (blocker) { await client.query('ROLLBACK'); return reply.code(409).send({ error: { code: 'PRIVACY_TRANSITION_BLOCKED', message: blocker } }); }
      const terminal = ['COMPLETED','REJECTED','CANCELLED'].includes(parsed.data.status);
      await client.query(
        'UPDATE public.privacy_requests SET status = $1, resolved_at = CASE WHEN $2 THEN now() ELSE NULL END, resolution_note = CASE WHEN $2 THEN $3 ELSE NULL END WHERE id = $4',
        [parsed.data.status, terminal, parsed.data.resolutionNote, record.rows[0].id],
      );
      await appendCaseEvent(client, record.rows[0].id, 'STATUS_CHANGED', record.rows[0].status, parsed.data.status, actorId, parsed.data.resolutionNote);
      await appendCaseAudit(client, actorId, 'PRIVACY_REQUEST_STATUS_CHANGED', record.rows[0].id,
        { status: record.rows[0].status }, { status: parsed.data.status }, parsed.data.resolutionNote, request.id);
      await client.query('COMMIT');
      return reply.send({ data: { requestNumber: number.data, status: parsed.data.status, resolvedAt: terminal ? new Date().toISOString() : null } });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      request.log.error({ err: error }, 'Privacy case status update failed');
      return reply.code(503).send({ error: { code: 'PRIVACY_WORKFLOW_FAILED', message: 'Could not update privacy case status' } });
    } finally { client.release(); }
  });

};
