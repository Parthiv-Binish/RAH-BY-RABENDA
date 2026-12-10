import { createHash, randomUUID } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';

type Options = { database: Pool | null };
const cookieConsentSchema = z.strictObject({
  necessary: z.literal(true),
  analytics: z.boolean(),
  personalization: z.boolean(),
  marketing: z.boolean(),
  policyVersion: z.string().trim().min(1).max(40),
});
function getVisitorKey(cookieHeader: string | undefined): { raw: string; hash: string; isNew: boolean } {
  const candidate = cookieHeader?.split(';').map((part) => part.trim()).find((part) => part.startsWith('rah_visitor_id='))?.slice('rah_visitor_id='.length);
  const raw = candidate && /^[0-9a-f-]{36}$/i.test(candidate) ? candidate : randomUUID();
  return { raw, hash: createHash('sha256').update(raw).digest('hex'), isNew: raw !== candidate };
}

export const cookieConsentRoutes: FastifyPluginAsync<Options> = async (app, { database }) => {
  app.get('/', async (request, reply) => {
    if (!database) return reply.code(503).send({ error: { code: 'CONSENT_UNAVAILABLE', message: 'Privacy preferences are temporarily unavailable' } });
    const candidate = request.headers.cookie?.split(';').map((part) => part.trim()).find((part) => part.startsWith('rah_visitor_id='))?.slice('rah_visitor_id='.length);
    if (!candidate || !/^[0-9a-f-]{36}$/i.test(candidate)) return reply.send({ data: null });
    const visitorHash = createHash('sha256').update(candidate).digest('hex');
    try {
      const result = await database.query(
        `SELECT necessary, analytics, personalization, marketing,
          policy_version AS "policyVersion", created_at AS "updatedAt"
         FROM public.cookie_consent_events
         WHERE visitor_key_hash = $1
         ORDER BY created_at DESC LIMIT 1`,
        [visitorHash],
      );
      return reply.send({ data: result.rows[0] ?? null });
    } catch (error) {
      request.log.error({ err: error }, 'Failed to read cookie preferences');
      return reply.code(503).send({ error: { code: 'CONSENT_UNAVAILABLE', message: 'Privacy preferences are temporarily unavailable' } });
    }
  });

  app.post('/', async (request, reply) => {
    if (!database) return reply.code(503).send({ error: { code: 'CONSENT_UNAVAILABLE', message: 'Privacy preferences are temporarily unavailable' } });
    const parsed = cookieConsentSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid cookie preference selection' } });
    const visitor = getVisitorKey(request.headers.cookie);
    const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
    if (visitor.isNew) reply.header('Set-Cookie', `rah_visitor_id=${visitor.raw}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax${secure}`);
    try {
      await database.query(
        `INSERT INTO public.cookie_consent_events (visitor_key_hash, necessary, analytics, personalization, marketing, policy_version)
         VALUES ($1, true, $2, $3, $4, $5)`,
        [visitor.hash, parsed.data.analytics, parsed.data.personalization, parsed.data.marketing, parsed.data.policyVersion],
      );
      return reply.code(204).send();
    } catch (error) {
      request.log.error({ err: error }, 'Failed to save cookie consent');
      return reply.code(503).send({ error: { code: 'CONSENT_UNAVAILABLE', message: 'Privacy preferences are temporarily unavailable' } });
    }
  });
};
