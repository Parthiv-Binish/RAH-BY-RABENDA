import type { FastifyPluginAsync } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { requireIdentity } from '../identity/oidc.js';

type Options = { database: Pool | null };

export function isConsentPolicyVersionCurrent(requested: string, configured = process.env.CUSTOMER_CONSENT_POLICY_VERSION): boolean {
  return Boolean(configured?.trim()) && requested === configured.trim();
}
const consentSchema = z.strictObject({
  purpose: z.enum(['MARKETING_EMAIL','MARKETING_SMS','MARKETING_WHATSAPP','PERSONALIZATION','ANALYTICS']),
  channel: z.enum(['EMAIL','SMS','WHATSAPP','WEB','APP']),
  decision: z.enum(['GRANTED','WITHDRAWN','DENIED']),
  policyVersion: z.string().trim().min(1).max(40),
  evidence: z.object({ interfaceVersion: z.string().trim().min(1).max(40).optional() }).default({}),
}).superRefine((value, context) => {
  const channelByPurpose: Record<string, string> = {
    MARKETING_EMAIL: 'EMAIL', MARKETING_SMS: 'SMS', MARKETING_WHATSAPP: 'WHATSAPP',
  };
  const requiredChannel = channelByPurpose[value.purpose];
  if (requiredChannel && value.channel !== requiredChannel) context.addIssue({ code: 'custom', path: ['channel'], message: 'Channel does not match consent purpose' });
  if ((value.purpose === 'ANALYTICS' || value.purpose === 'PERSONALIZATION') && !['WEB','APP'].includes(value.channel)) {
    context.addIssue({ code: 'custom', path: ['channel'], message: 'This consent purpose is only available for web or app' });
  }
});

export const customerConsentRoutes: FastifyPluginAsync<Options> = async (app, { database }) => {
  app.addHook('preHandler', requireIdentity);
  app.get('/', async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'CONSENT_UNAVAILABLE', message: 'Consent history is temporarily unavailable' } });
    const user = await database.query<{ id: string }>(
      "SELECT id FROM public.app_users WHERE auth_issuer = $1 AND auth_subject = $2 AND user_type = 'CUSTOMER' AND status = 'ACTIVE' LIMIT 1",
      [request.identity.issuer, request.identity.subject],
    );
    if (!user.rows[0]) return reply.code(403).send({ error: { code: 'CUSTOMER_NOT_PROVISIONED', message: 'Customer account is not provisioned' } });
    const events = await database.query(
      `SELECT DISTINCT ON (purpose, channel) purpose, channel, decision, policy_version AS "policyVersion", created_at AS "updatedAt"
       FROM public.consent_events WHERE user_id = $1 ORDER BY purpose, channel, created_at DESC`, [user.rows[0].id],
    );
    return reply.send({ data: events.rows });
  });
  app.post('/', async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'CONSENT_UNAVAILABLE', message: 'Consent preferences are temporarily unavailable' } });
    const parsed = consentSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid consent preference' } });
    if (!isConsentPolicyVersionCurrent(parsed.data.policyVersion)) {
      return reply.code(409).send({ error: { code: 'CONSENT_POLICY_VERSION_UNAVAILABLE', message: 'The approved customer consent notice version is not configured or does not match. Preferences were not changed.' } });
    }
    const user = await database.query<{ id: string }>(
      "SELECT id FROM public.app_users WHERE auth_issuer = $1 AND auth_subject = $2 AND user_type = 'CUSTOMER' AND status = 'ACTIVE' LIMIT 1",
      [request.identity.issuer, request.identity.subject],
    );
    if (!user.rows[0]) return reply.code(403).send({ error: { code: 'CUSTOMER_NOT_PROVISIONED', message: 'Customer account is not provisioned' } });
    try {
      const result = await database.query(
        `INSERT INTO public.consent_events (user_id, purpose, channel, decision, policy_version, captured_via, evidence)
         VALUES ($1, $2, $3, $4, $5, 'WEB_PREFERENCE_CENTER', $6::jsonb)
         RETURNING id, purpose, channel, decision, policy_version AS "policyVersion", created_at AS "createdAt"`,
        [user.rows[0].id, parsed.data.purpose, parsed.data.channel, parsed.data.decision, parsed.data.policyVersion,
          JSON.stringify({ ...parsed.data.evidence, requestId: request.id, userAgent: request.headers['user-agent'] ?? null })],
      );
      return reply.code(201).send({ data: result.rows[0] });
    } catch (error) {
      request.log.error({ err: error }, 'Failed to record customer consent');
      return reply.code(503).send({ error: { code: 'CONSENT_UNAVAILABLE', message: 'Consent preferences are temporarily unavailable' } });
    }
  });
};
