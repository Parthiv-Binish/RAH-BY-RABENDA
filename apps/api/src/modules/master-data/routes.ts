import type { FastifyPluginAsync } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { requireIdentity } from '../identity/oidc.js';
import { requirePermission } from '../access/guards.js';
import { departmentCreateSchema } from './schemas.js';

type Options = { database: Pool | null };
export const masterDataRoutes: FastifyPluginAsync<Options> = async (app, { database }) => {
  app.get('/departments', async (_request, reply) => {
    if (!database) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Reference data is temporarily unavailable' } });
    try {
      const result = await database.query(
        'SELECT id, code, name, sort_order AS "sortOrder" FROM public.departments WHERE active = true ORDER BY sort_order, name',
      );
      return reply.send({ data: result.rows });
    } catch (error) {
      app.log.error({ err: error }, 'Failed to read departments');
      return reply.code(503).send({ error: { code: 'MASTER_DATA_UNAVAILABLE', message: 'Reference data is temporarily unavailable' } });
    }
  });


  // Public, read-only Indian postal reference data used to build customer address forms.
  app.get('/postal-codes', async (request, reply) => {
    if (!database) return reply.code(503).send({ error: { code: 'MASTER_DATA_UNAVAILABLE', message: 'Postal reference data is temporarily unavailable' } });
    const parsed = z.object({ q: z.string().regex(/^[0-9]{3,6}$/) }).safeParse(request.query);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Enter at least three digits of a valid Indian PIN code' } });
    try {
      const result = await database.query(
        `SELECT pc.id, pc.code, min(s.name) AS state, string_agg(DISTINCT d.name, ', ') AS district
         FROM public.postal_codes pc
         JOIN public.post_offices po ON po.postal_code_id = pc.id AND po.active = true
         JOIN public.districts d ON d.id = po.district_id AND d.active = true
         JOIN public.states s ON s.id = d.state_id AND s.active = true
         JOIN public.countries c ON c.id = s.country_id AND c.iso2 = 'IN' AND c.active = true
         WHERE pc.active = true AND pc.code LIKE $1
         GROUP BY pc.id, pc.code
         ORDER BY pc.code LIMIT 20`,
        [`${parsed.data.q}%`],
      );
      return reply.send({ data: result.rows });
    } catch (error) {
      request.log.error({ err: error }, 'Postal code lookup failed');
      return reply.code(503).send({ error: { code: 'POSTAL_LOOKUP_UNAVAILABLE', message: 'Postal reference data is unavailable' } });
    }
  });

  app.get<{ Params: { postalCodeId: string } }>('/postal-codes/:postalCodeId/post-offices', async (request, reply) => {
    if (!database) return reply.code(503).send({ error: { code: 'MASTER_DATA_UNAVAILABLE', message: 'Postal reference data is temporarily unavailable' } });
    const id = z.string().uuid().safeParse(request.params.postalCodeId);
    if (!id.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid postal code reference' } });
    try {
      const result = await database.query(
        `SELECT po.id, po.name, COALESCE(ci.name, d.name) AS city, d.name AS district, s.name AS state
         FROM public.post_offices po
         JOIN public.postal_codes pc ON pc.id = po.postal_code_id AND pc.active = true
         JOIN public.districts d ON d.id = po.district_id AND d.active = true
         JOIN public.states s ON s.id = d.state_id AND s.active = true
         JOIN public.countries c ON c.id = s.country_id AND c.iso2 = 'IN' AND c.active = true
         LEFT JOIN public.cities ci ON ci.id = po.city_id
         WHERE po.postal_code_id = $1 AND po.active = true
         ORDER BY po.name LIMIT 100`,
        [id.data],
      );
      return reply.send({ data: result.rows });
    } catch (error) {
      request.log.error({ err: error }, 'Post office lookup failed');
      return reply.code(503).send({ error: { code: 'POST_OFFICE_LOOKUP_UNAVAILABLE', message: 'Post office reference data is unavailable' } });
    }
  });

  app.post('/departments', {
    preHandler: [requireIdentity, requirePermission(database, 'master_data.department.write', () => ({ type: 'GLOBAL' }))],
  }, async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'MASTER_DATA_UNAVAILABLE', message: 'Master data service is temporarily unavailable' } });
    const parsed = departmentCreateSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Check the department fields', fieldErrors: parsed.error.flatten().fieldErrors } });
    }

    const client = await database.connect();
    try {
      await client.query('BEGIN');
      const actor = await client.query<{ id: string }>(
        'SELECT id FROM public.app_users WHERE auth_subject = $1 AND auth_issuer = $2 AND status = \'ACTIVE\'',
        [request.identity.subject, request.identity.issuer],
      );
      if (!actor.rows[0]) {
        await client.query('ROLLBACK');
        return reply.code(403).send({ error: { code: 'UNKNOWN_IDENTITY', message: 'Application identity is not provisioned' } });
      }
      const created = await client.query<{ id: string; code: string; name: string; sortOrder: number; active: boolean }>(
        'INSERT INTO public.departments (code, name, sort_order) VALUES ($1, $2, $3) RETURNING id, code, name, sort_order AS "sortOrder", active',
        [parsed.data.code, parsed.data.name, parsed.data.sortOrder],
      );
      const department = created.rows[0];
      if (!department) throw new Error('Department insert returned no row');
      await client.query(
        `INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, after_json, reason, correlation_id, source_ip, user_agent)
         VALUES ($1, 'MASTER_DATA_CREATE', 'departments', $2, $3::jsonb, $4, $5, $6, $7)`,
        [actor.rows[0].id, department.id, JSON.stringify(department), parsed.data.reason, request.id, request.ip, request.headers['user-agent'] ?? null],
      );
      await client.query('COMMIT');
      return reply.code(201).send({ data: department });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      if (typeof error === 'object' && error !== null && 'code' in error && error.code === '23505') {
        return reply.code(409).send({ error: { code: 'DUPLICATE_MASTER_DATA', message: 'A department with this code already exists' } });
      }
      request.log.error({ err: error }, 'Failed to create department');
      return reply.code(500).send({ error: { code: 'MASTER_DATA_CREATE_FAILED', message: 'Could not create department' } });
    } finally {
      client.release();
    }
  });
};
