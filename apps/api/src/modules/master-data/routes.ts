import type { FastifyPluginAsync } from 'fastify';
import type { Pool } from 'pg';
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
