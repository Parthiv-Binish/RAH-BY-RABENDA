import type { FastifyPluginAsync } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import { z } from 'zod';
import { requirePermission } from '../access/guards.js';

type Options = { database: Pool | null };
const globalScope = () => ({ type: 'GLOBAL' as const });
export const campaignSchema = z.strictObject({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9_-]{1,39}$/),
  name: z.string().trim().min(2).max(160),
  channel: z.enum(['EMAIL','SMS','WHATSAPP','PUSH']),
  templateId: z.string().uuid(),
  segmentId: z.string().uuid().nullable().optional(),
  timezone: z.string().trim().min(1).max(80).default('Asia/Kolkata'),
  scheduledAt: z.string().datetime({ offset: true }),
});
export const campaignNoteSchema = z.strictObject({ note: z.string().trim().min(10).max(500) });
const campaignIdSchema = z.string().uuid();

async function staffActor(client: PoolClient, identity: { issuer: string; subject: string }): Promise<string | null> {
  const result = await client.query<{ id: string }>(
    "SELECT id FROM public.app_users WHERE auth_issuer=$1 AND auth_subject=$2 AND user_type='STAFF' AND status='ACTIVE' FOR SHARE",
    [identity.issuer, identity.subject],
  );
  return result.rows[0]?.id ?? null;
}

export const marketingAdminRoutes: FastifyPluginAsync<Options> = async (app, { database }) => {
  app.get('/templates', { preHandler: requirePermission(database, 'marketing.campaign.manage', globalScope) }, async (_request, reply) => {
    if (!database) return reply.code(503).send({ error: { code: 'MARKETING_UNAVAILABLE', message: 'Marketing templates are unavailable' } });
    const result = await database.query(
      `SELECT id, code, channel, locale, version, subject, approval_status AS "approvalStatus"
       FROM public.communication_templates WHERE active = true AND approval_status = 'APPROVED'
       ORDER BY code, channel, locale, version DESC LIMIT 200`,
    );
    return reply.send({ data: result.rows });
  });

  app.get('/segments', { preHandler: requirePermission(database, 'marketing.campaign.manage', globalScope) }, async (request, reply) => {
    if (!database) return reply.code(503).send({ error: { code: 'MARKETING_UNAVAILABLE', message: 'Customer segments are unavailable' } });
    try {
      const result = await database.query(
        `SELECT s.id, s.code, s.name, s.description, s.version,
          count(m.customer_id)::int AS "memberCount"
         FROM public.customer_segments s
         LEFT JOIN public.customer_segment_members m ON m.segment_id=s.id
         WHERE s.status='ACTIVE'
         GROUP BY s.id
         ORDER BY s.name LIMIT 200`,
      );
      return reply.send({ data: result.rows });
    } catch (error) {
      request.log.error({ err: error }, 'Active customer segment query failed');
      return reply.code(503).send({ error: { code: 'MARKETING_UNAVAILABLE', message: 'Customer segments are unavailable' } });
    }
  });

  app.get('/campaigns', { preHandler: requirePermission(database, 'marketing.campaign.manage', globalScope) }, async (_request, reply) => {
    if (!database) return reply.code(503).send({ error: { code: 'MARKETING_UNAVAILABLE', message: 'Campaigns are unavailable' } });
    const result = await database.query(
      `SELECT c.id, c.code, c.name, c.channel, c.status, c.timezone,
        c.scheduled_at AS "scheduledAt", c.created_at AS "createdAt",
        c.segment_id AS "segmentId", s.name AS "segmentName",
        t.code AS "templateCode", c.created_by AS "createdBy", c.approved_by AS "approvedBy"
       FROM public.marketing_campaigns c
       LEFT JOIN public.customer_segments s ON s.id = c.segment_id
       JOIN public.communication_templates t ON t.id = c.template_id
       ORDER BY c.created_at DESC LIMIT 100`,
    );
    return reply.send({ data: result.rows });
  });

  app.get<{ Params: { campaignId: string } }>('/campaigns/:campaignId/audience-preview', {
    preHandler: requirePermission(database, 'marketing.campaign.manage', globalScope),
  }, async (request, reply) => {
    if (!database) return reply.code(503).send({ error: { code: 'MARKETING_UNAVAILABLE', message: 'Audience preview is unavailable' } });
    const id = z.string().uuid().safeParse(request.params.campaignId);
    if (!id.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid campaign ID' } });
    try {
      const result = await database.query(
        `WITH campaign AS (
          SELECT c.id, c.segment_id, c.channel,
            CASE c.channel
              WHEN 'EMAIL' THEN 'MARKETING_EMAIL'
              WHEN 'SMS' THEN 'MARKETING_SMS'
              WHEN 'WHATSAPP' THEN 'MARKETING_WHATSAPP'
              ELSE NULL
            END AS consent_purpose,
            CASE WHEN c.segment_id IS NULL OR EXISTS (
              SELECT 1 FROM public.customer_segments s WHERE s.id=c.segment_id AND s.status='ACTIVE'
            ) THEN true ELSE false END AS segment_active
          FROM public.marketing_campaigns c WHERE c.id=$1
        ), candidates AS (
          SELECT u.id AS customer_id, c.id AS campaign_id, c.channel, c.consent_purpose
          FROM campaign c
          JOIN public.app_users u ON u.user_type='CUSTOMER' AND u.status='ACTIVE'
          WHERE c.segment_active AND (c.segment_id IS NULL OR EXISTS (
            SELECT 1 FROM public.customer_segment_members m
            WHERE m.segment_id=c.segment_id AND m.customer_id=u.id
          ))
        ), decisions AS (
          SELECT candidates.customer_id, latest.decision
          FROM candidates
          LEFT JOIN LATERAL (
            SELECT ce.decision
            FROM public.consent_events ce
            WHERE ce.user_id=candidates.customer_id
              AND ce.purpose=candidates.consent_purpose
              AND ce.channel=candidates.channel
            ORDER BY ce.created_at DESC, ce.id DESC LIMIT 1
          ) latest ON true
        )
        SELECT c.id AS "campaignId", c.channel, c.consent_purpose AS "consentPurpose",
          c.segment_active AS "segmentActive",
          (SELECT count(*)::int FROM candidates) AS "audienceCount",
          (SELECT count(*)::int FROM decisions WHERE decision='GRANTED') AS "consentedCount",
          (SELECT count(*)::int FROM decisions WHERE decision IS DISTINCT FROM 'GRANTED') AS "suppressedCount",
          true AS "previewOnly", false AS "deliveryEnabled"
        FROM campaign c`,
        [id.data],
      );
      if (!result.rows[0]) return reply.code(404).send({ error: { code: 'CAMPAIGN_NOT_FOUND', message: 'Campaign not found' } });
      return reply.send({ data: result.rows[0] });
    } catch (error) {
      request.log.error({ err: error }, 'Campaign audience preview failed');
      return reply.code(503).send({ error: { code: 'AUDIENCE_PREVIEW_FAILED', message: 'Could not calculate campaign audience preview' } });
    }
  });

  app.post('/campaigns', { preHandler: requirePermission(database, 'marketing.campaign.manage', globalScope) }, async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'MARKETING_UNAVAILABLE', message: 'Campaign authoring is unavailable' } });
    const parsed = campaignSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid campaign draft' } });
    if (new Date(parsed.data.scheduledAt).getTime() <= Date.now()) return reply.code(422).send({ error: { code: 'SCHEDULE_MUST_BE_FUTURE', message: 'Campaign schedule must be in the future' } });
    try { new Intl.DateTimeFormat('en-IN', { timeZone: parsed.data.timezone }); }
    catch { return reply.code(400).send({ error: { code: 'INVALID_TIMEZONE', message: 'Campaign timezone is invalid' } }); }
    const client = await database.connect();
    try {
      await client.query('BEGIN');
      const actorId = await staffActor(client, request.identity);
      if (!actorId) { await client.query('ROLLBACK'); return reply.code(403).send({ error: { code: 'STAFF_NOT_PROVISIONED', message: 'Staff account is not provisioned' } }); }
      const template = await client.query(
        "SELECT id FROM public.communication_templates WHERE id=$1 AND channel=$2 AND active=true AND approval_status='APPROVED' FOR SHARE",
        [parsed.data.templateId, parsed.data.channel],
      );
      if (!template.rows[0]) { await client.query('ROLLBACK'); return reply.code(422).send({ error: { code: 'APPROVED_TEMPLATE_REQUIRED', message: 'Choose an active, approved template for the selected channel' } }); }
      if (parsed.data.segmentId) {
        const segment = await client.query("SELECT id FROM public.customer_segments WHERE id=$1 AND status='ACTIVE' FOR SHARE", [parsed.data.segmentId]);
        if (!segment.rows[0]) { await client.query('ROLLBACK'); return reply.code(422).send({ error: { code: 'ACTIVE_SEGMENT_REQUIRED', message: 'Choose an active customer segment' } }); }
      }
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO public.marketing_campaigns (code,name,channel,segment_id,template_id,status,timezone,scheduled_at,created_by)
         VALUES ($1,$2,$3,$4,$5,'DRAFT',$6,$7,$8) RETURNING id`,
        [parsed.data.code,parsed.data.name,parsed.data.channel,parsed.data.segmentId ?? null,parsed.data.templateId,
          parsed.data.timezone,parsed.data.scheduledAt,actorId],
      );
      const campaignId = inserted.rows[0]?.id;
      if (!campaignId) throw new Error('Campaign insert returned no id');
      await client.query(
        "INSERT INTO public.audit_logs (actor_id,action,entity_type,entity_id,after_json,reason,correlation_id) VALUES ($1,'MARKETING_CAMPAIGN_CREATED','MARKETING_CAMPAIGN',$2,$3::jsonb,'Campaign draft created',$4)",
        [actorId,campaignId,JSON.stringify({code:parsed.data.code,channel:parsed.data.channel,templateId:parsed.data.templateId,segmentId:parsed.data.segmentId ?? null,scheduledAt:parsed.data.scheduledAt}),request.id],
      );
      await client.query('COMMIT');
      return reply.code(201).send({ data: { id: campaignId, status: 'DRAFT' } });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      if ((error as { code?: string }).code === '23505') return reply.code(409).send({ error: { code: 'CAMPAIGN_CODE_CONFLICT', message: 'Campaign code already exists' } });
      request.log.error({ err: error }, 'Campaign draft creation failed');
      return reply.code(500).send({ error: { code: 'CAMPAIGN_CREATE_FAILED', message: 'Could not create campaign draft' } });
    } finally { client.release(); }
  });

  app.post<{ Params: { campaignId: string } }>('/campaigns/:campaignId/submit', {
    preHandler: requirePermission(database, 'marketing.campaign.manage', globalScope),
  }, async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'MARKETING_UNAVAILABLE', message: 'Campaign workflow is unavailable' } });
    const id = campaignIdSchema.safeParse(request.params.campaignId);
    const parsed = campaignNoteSchema.safeParse(request.body);
    if (!id.success || !parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid campaign submission' } });
    const client = await database.connect();
    try {
      await client.query('BEGIN');
      const actorId = await staffActor(client, request.identity);
      if (!actorId) { await client.query('ROLLBACK'); return reply.code(403).send({ error: { code: 'STAFF_NOT_PROVISIONED', message: 'Staff account is not provisioned' } }); }
      const campaign = await client.query<{ id: string; status: string; created_by: string; scheduled_at: Date; template_id: string; channel: string; segment_id: string | null }>(
        'SELECT id,status,created_by,scheduled_at,template_id,channel,segment_id FROM public.marketing_campaigns WHERE id=$1 FOR UPDATE',[id.data]);
      const item = campaign.rows[0];
      if (!item) { await client.query('ROLLBACK'); return reply.code(404).send({ error: { code: 'CAMPAIGN_NOT_FOUND', message: 'Campaign not found' } }); }
      if (item.created_by !== actorId) { await client.query('ROLLBACK'); return reply.code(403).send({ error: { code: 'CAMPAIGN_MAKER_ONLY', message: 'Only the campaign maker can submit this draft' } }); }
      if (item.status !== 'DRAFT') { await client.query('ROLLBACK'); return reply.code(409).send({ error: { code: 'CAMPAIGN_INVALID_STATE', message: 'Only draft campaigns can be submitted' } }); }
      if (new Date(item.scheduled_at).getTime() <= Date.now()) { await client.query('ROLLBACK'); return reply.code(422).send({ error: { code: 'SCHEDULE_MUST_BE_FUTURE', message: 'Campaign schedule must still be in the future' } }); }
      const template = await client.query("SELECT id FROM public.communication_templates WHERE id=$1 AND channel=$2 AND active=true AND approval_status='APPROVED' FOR SHARE",[item.template_id,item.channel]);
      if (!template.rows[0]) { await client.query('ROLLBACK'); return reply.code(409).send({ error: { code: 'TEMPLATE_NO_LONGER_APPROVED', message: 'Campaign template is no longer approved' } }); }
      if (item.segment_id) {
        const segment = await client.query("SELECT id FROM public.customer_segments WHERE id=$1 AND status='ACTIVE' FOR SHARE", [item.segment_id]);
        if (!segment.rows[0]) { await client.query('ROLLBACK'); return reply.code(409).send({ error: { code: 'SEGMENT_NO_LONGER_ACTIVE', message: 'Campaign segment is no longer active' } }); }
      }
      await client.query("UPDATE public.marketing_campaigns SET status='PENDING_APPROVAL', updated_at=now() WHERE id=$1",[id.data]);
      await client.query("INSERT INTO public.audit_logs (actor_id,action,entity_type,entity_id,after_json,reason,correlation_id) VALUES ($1,'MARKETING_CAMPAIGN_SUBMITTED','MARKETING_CAMPAIGN',$2,$3::jsonb,$4,$5)",
        [actorId,id.data,JSON.stringify({status:'PENDING_APPROVAL'}),parsed.data.note,request.id]);
      await client.query('COMMIT'); return reply.send({ data: { id: id.data, status: 'PENDING_APPROVAL' } });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      request.log.error({ err: error }, 'Campaign submission failed');
      return reply.code(500).send({ error: { code: 'CAMPAIGN_SUBMIT_FAILED', message: 'Could not submit campaign' } });
    } finally { client.release(); }
  });

  app.post<{ Params: { campaignId: string } }>('/campaigns/:campaignId/approve', {
    preHandler: requirePermission(database, 'marketing.campaign.approve', globalScope),
  }, async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'MARKETING_UNAVAILABLE', message: 'Campaign approval is unavailable' } });
    const id = campaignIdSchema.safeParse(request.params.campaignId);
    const parsed = campaignNoteSchema.safeParse(request.body);
    if (!id.success || !parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid campaign approval' } });
    const client = await database.connect();
    try {
      await client.query('BEGIN');
      const reviewerId = await staffActor(client, request.identity);
      if (!reviewerId) { await client.query('ROLLBACK'); return reply.code(403).send({ error: { code: 'STAFF_NOT_PROVISIONED', message: 'Staff account is not provisioned' } }); }
      const campaign = await client.query<{ id: string; status: string; created_by: string; scheduled_at: Date; segment_id: string | null; template_id: string; channel: string }>(
        'SELECT id,status,created_by,scheduled_at,segment_id,template_id,channel FROM public.marketing_campaigns WHERE id=$1 FOR UPDATE',[id.data]);
      const item = campaign.rows[0];
      if (!item) { await client.query('ROLLBACK'); return reply.code(404).send({ error: { code: 'CAMPAIGN_NOT_FOUND', message: 'Campaign not found' } }); }
      if (item.status !== 'PENDING_APPROVAL') { await client.query('ROLLBACK'); return reply.code(409).send({ error: { code: 'CAMPAIGN_INVALID_STATE', message: 'Only submitted campaigns can be approved' } }); }
      if (item.created_by === reviewerId) { await client.query('ROLLBACK'); return reply.code(403).send({ error: { code: 'MAKER_CHECKER_REQUIRED', message: 'The campaign maker cannot approve their own campaign' } }); }
      if (new Date(item.scheduled_at).getTime() <= Date.now()) { await client.query('ROLLBACK'); return reply.code(409).send({ error: { code: 'CAMPAIGN_SCHEDULE_EXPIRED', message: 'The scheduled time has passed; create a new draft with a future schedule' } }); }
      const template = await client.query("SELECT id FROM public.communication_templates WHERE id=$1 AND channel=$2 AND active=true AND approval_status='APPROVED' FOR SHARE", [item.template_id, item.channel]);
      if (!template.rows[0]) { await client.query('ROLLBACK'); return reply.code(409).send({ error: { code: 'TEMPLATE_NO_LONGER_APPROVED', message: 'Campaign template is no longer approved' } }); }
      if (item.segment_id) {
        const segment = await client.query("SELECT id FROM public.customer_segments WHERE id=$1 AND status='ACTIVE' FOR SHARE", [item.segment_id]);
        if (!segment.rows[0]) { await client.query('ROLLBACK'); return reply.code(409).send({ error: { code: 'SEGMENT_NO_LONGER_ACTIVE', message: 'Campaign segment is no longer active' } }); }
      }
      await client.query("INSERT INTO public.campaign_approvals (campaign_id,reviewer_id,decision,reason) VALUES ($1,$2,'APPROVED',$3)",[id.data,reviewerId,parsed.data.note]);
      await client.query("UPDATE public.marketing_campaigns SET status='SCHEDULED',approved_by=$2,approved_at=now(),updated_at=now() WHERE id=$1",[id.data,reviewerId]);
      await client.query("INSERT INTO public.audit_logs (actor_id,action,entity_type,entity_id,after_json,reason,correlation_id) VALUES ($1,'MARKETING_CAMPAIGN_APPROVED','MARKETING_CAMPAIGN',$2,$3::jsonb,$4,$5)",
        [reviewerId,id.data,JSON.stringify({status:'SCHEDULED',approvedBy:reviewerId}),parsed.data.note,request.id]);
      await client.query('COMMIT'); return reply.send({ data: { id: id.data, status: 'SCHEDULED' } });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      request.log.error({ err: error }, 'Campaign approval failed');
      return reply.code(500).send({ error: { code: 'CAMPAIGN_APPROVAL_FAILED', message: 'Could not approve campaign' } });
    } finally { client.release(); }
  });

  app.post<{ Params: { campaignId: string } }>('/campaigns/:campaignId/pause', {
    preHandler: requirePermission(database, 'marketing.campaign.manage', globalScope),
  }, async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'MARKETING_UNAVAILABLE', message: 'Campaign control is unavailable' } });
    const id = campaignIdSchema.safeParse(request.params.campaignId);
    const parsed = campaignNoteSchema.safeParse(request.body);
    if (!id.success || !parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid campaign pause request' } });
    const client = await database.connect();
    try {
      await client.query('BEGIN');
      const actorId = await staffActor(client, request.identity);
      if (!actorId) { await client.query('ROLLBACK'); return reply.code(403).send({ error: { code: 'STAFF_NOT_PROVISIONED', message: 'Staff account is not provisioned' } }); }
      const campaign = await client.query<{ status: string }>('SELECT status FROM public.marketing_campaigns WHERE id=$1 FOR UPDATE',[id.data]);
      if (!campaign.rows[0]) { await client.query('ROLLBACK'); return reply.code(404).send({ error: { code: 'CAMPAIGN_NOT_FOUND', message: 'Campaign not found' } }); }
      if (!['SCHEDULED','ACTIVE'].includes(campaign.rows[0].status)) { await client.query('ROLLBACK'); return reply.code(409).send({ error: { code: 'CAMPAIGN_INVALID_STATE', message: 'Only scheduled or active campaigns can be paused' } }); }
      await client.query("UPDATE public.marketing_campaigns SET status='PAUSED',updated_at=now() WHERE id=$1",[id.data]);
      await client.query("INSERT INTO public.audit_logs (actor_id,action,entity_type,entity_id,before_json,after_json,reason,correlation_id) VALUES ($1,'MARKETING_CAMPAIGN_PAUSED','MARKETING_CAMPAIGN',$2,$3::jsonb,$4::jsonb,$5,$6)",
        [actorId,id.data,JSON.stringify({status:campaign.rows[0].status}),JSON.stringify({status:'PAUSED'}),parsed.data.note,request.id]);
      await client.query('COMMIT'); return reply.send({ data: { id: id.data, status: 'PAUSED' } });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined); request.log.error({ err: error }, 'Campaign pause failed');
      return reply.code(500).send({ error: { code: 'CAMPAIGN_PAUSE_FAILED', message: 'Could not pause campaign' } });
    } finally { client.release(); }
  });
};
