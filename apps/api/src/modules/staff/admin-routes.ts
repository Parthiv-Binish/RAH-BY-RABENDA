import type { FastifyPluginAsync } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import { z } from 'zod';
import { requirePermission } from '../access/guards.js';

type Options = { database: Pool | null };
const globalScope = () => ({ type: 'GLOBAL' as const });
const createStaffSchema = z.strictObject({
  issuer: z.string().url().max(500),
  subject: z.string().trim().min(1).max(500),
  employeeCode: z.string().trim().min(2).max(40).regex(/^[A-Za-z0-9_-]+$/),
  department: z.string().trim().max(120).nullable().optional(),
  jobTitle: z.string().trim().max(120).nullable().optional(),
  roles: z.array(z.strictObject({
    roleId: z.string().uuid(),
    scopeId: z.string().uuid().nullable().optional(),
    expiresAt: z.string().datetime({ offset: true }).nullable().optional(),
  })).min(1).max(20),
});
const grantSchema = z.strictObject({
  roleId: z.string().uuid(),
  scopeId: z.string().uuid().nullable().optional(),
  expiresAt: z.string().datetime({ offset: true }).nullable().optional(),
});
const statusSchema = z.strictObject({ status: z.enum(['ACTIVE', 'SUSPENDED', 'CLOSED']) });

async function actorId(client: PoolClient, issuer: string, subject: string): Promise<string> {
  const result = await client.query<{ id: string }>(
    "SELECT id FROM public.app_users WHERE auth_issuer=$1 AND auth_subject=$2 AND user_type='STAFF' AND status='ACTIVE' FOR SHARE",
    [issuer, subject],
  );
  if (!result.rows[0]) throw new Error('STAFF_NOT_PROVISIONED');
  return result.rows[0].id;
}

export const staffAdminRoutes: FastifyPluginAsync<Options> = async (app, { database }) => {
  app.get('/roles', { preHandler: requirePermission(database, 'staff.manage', globalScope) }, async (_request, reply) => {
    if (!database) return reply.code(503).send({ error: { code: 'STAFF_UNAVAILABLE', message: 'Staff administration is unavailable' } });
    const result = await database.query(
      'SELECT id, code, name, description, scope_type AS "scopeType" FROM public.roles ORDER BY name',
    );
    return reply.send({ data: result.rows });
  });

  app.get('/', { preHandler: requirePermission(database, 'staff.manage', globalScope) }, async (_request, reply) => {
    if (!database) return reply.code(503).send({ error: { code: 'STAFF_UNAVAILABLE', message: 'Staff directory is unavailable' } });
    const result = await database.query(
      `SELECT u.id, u.auth_issuer AS issuer, u.auth_subject AS subject, u.status AS "userStatus",
        sp.employee_code AS "employeeCode", sp.department, sp.job_title AS "jobTitle", sp.status AS "profileStatus",
        sp.created_at AS "createdAt",
        COALESCE(json_agg(json_build_object('grantId', ur.id, 'roleId', r.id, 'roleCode', r.code,
          'roleName', r.name, 'scopeType', ur.scope_type, 'scopeId', ur.scope_id, 'expiresAt', ur.expires_at))
          FILTER (WHERE ur.id IS NOT NULL AND (ur.expires_at IS NULL OR ur.expires_at > now())), '[]'::json) AS roles
       FROM public.app_users u JOIN public.staff_profiles sp ON sp.user_id=u.id
       LEFT JOIN public.user_roles ur ON ur.user_id=u.id
       LEFT JOIN public.roles r ON r.id=ur.role_id
       WHERE u.user_type='STAFF'
       GROUP BY u.id, sp.user_id
       ORDER BY sp.employee_code LIMIT 500`,
    );
    return reply.send({ data: result.rows });
  });

  app.post('/', { preHandler: requirePermission(database, 'staff.manage', globalScope) }, async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'STAFF_UNAVAILABLE', message: 'Staff provisioning is unavailable' } });
    const parsed = createStaffSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Enter a valid identity, employee code and at least one role' } });
    const data = parsed.data;
    if (new URL(data.issuer).protocol !== 'https:') return reply.code(400).send({ error: { code: 'INVALID_ISSUER', message: 'Staff identity issuer must use HTTPS' } });
    const client = await database.connect();
    try {
      await client.query('BEGIN');
      const actor = await actorId(client, request.identity.issuer, request.identity.subject);
      const roleIds = [...new Set(data.roles.map((item) => item.roleId))];
      const roles = await client.query<{ id: string; code: string; scope_type: string }>(
        'SELECT id, code, scope_type FROM public.roles WHERE id = ANY($1::uuid[]) FOR SHARE', [roleIds],
      );
      if (roles.rows.length !== roleIds.length) {
        await client.query('ROLLBACK');
        return reply.code(422).send({ error: { code: 'ROLE_NOT_FOUND', message: 'One or more selected roles do not exist' } });
      }
      for (const grant of data.roles) {
        const role = roles.rows.find((item) => item.id === grant.roleId);
        if (!role || (role.scope_type === 'GLOBAL' && grant.scopeId) || (role.scope_type !== 'GLOBAL' && !grant.scopeId)) {
          await client.query('ROLLBACK');
          return reply.code(422).send({ error: { code: 'ROLE_SCOPE_INVALID', message: 'Each role must have a valid scope matching its role type' } });
        }
      }
      const user = await client.query<{ id: string }>(
        `INSERT INTO public.app_users (auth_issuer, auth_subject, user_type, status)
         VALUES ($1,$2,'STAFF','ACTIVE') ON CONFLICT (auth_issuer, auth_subject) DO NOTHING RETURNING id`,
        [data.issuer, data.subject],
      );
      if (!user.rows[0]) {
        await client.query('ROLLBACK');
        return reply.code(409).send({ error: { code: 'IDENTITY_ALREADY_REGISTERED', message: 'This identity is already registered. Use staff management to update its existing record.' } });
      }
      const staffId = user.rows[0].id;
      await client.query(
        'INSERT INTO public.staff_profiles (user_id, employee_code, department, job_title, status) VALUES ($1,$2,$3,$4,\'ACTIVE\')',
        [staffId, data.employeeCode, data.department ?? null, data.jobTitle ?? null],
      );
      for (const grant of data.roles) {
        await client.query(
          'INSERT INTO public.user_roles (user_id, role_id, scope_type, scope_id, granted_by, expires_at) SELECT $1, r.id, r.scope_type, $3, $4, $5 FROM public.roles r WHERE r.id=$2',
          [staffId, grant.roleId, grant.scopeId ?? null, actor, grant.expiresAt ?? null],
        );
      }
      await client.query(
        `INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, after_json, reason, correlation_id)
         VALUES ($1,'STAFF_PROVISIONED','STAFF',$2,$3::jsonb,'Authorised administrator provisioned staff identity',$4)`,
        [actor, staffId, JSON.stringify({ employeeCode: data.employeeCode, roleIds }), request.id],
      );
      await client.query('COMMIT');
      return reply.code(201).send({ data: { staffId, employeeCode: data.employeeCode, roles: data.roles.length, status: 'ACTIVE' } });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      if (error instanceof Error && error.message === 'STAFF_NOT_PROVISIONED') return reply.code(403).send({ error: { code: 'STAFF_NOT_PROVISIONED', message: 'Administrator account is not provisioned' } });
      if (typeof error === 'object' && error !== null && 'code' in error && error.code === '23505') return reply.code(409).send({ error: { code: 'STAFF_CONFLICT', message: 'Employee code or identity already exists' } });
      request.log.error({ err: error }, 'Staff provisioning failed');
      return reply.code(503).send({ error: { code: 'STAFF_PROVISIONING_FAILED', message: 'Could not provision staff account' } });
    } finally { client.release(); }
  });

  app.post('/:userId/roles', { preHandler: requirePermission(database, 'staff.manage', globalScope) }, async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'STAFF_UNAVAILABLE', message: 'Role assignment is unavailable' } });
    const userId = z.string().uuid().safeParse((request.params as { userId?: string }).userId);
    const parsed = grantSchema.safeParse(request.body);
    if (!userId.success || !parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid role assignment' } });
    const client = await database.connect();
    try {
      await client.query('BEGIN');
      const actor = await actorId(client, request.identity.issuer, request.identity.subject);
      const target = await client.query("SELECT id FROM public.app_users WHERE id=$1 AND user_type='STAFF' FOR UPDATE", [userId.data]);
      if (!target.rows[0]) { await client.query('ROLLBACK'); return reply.code(404).send({ error: { code: 'STAFF_NOT_FOUND', message: 'Staff account not found' } }); }
      const role = await client.query<{ id: string; scope_type: string }>('SELECT id, scope_type FROM public.roles WHERE id=$1', [parsed.data.roleId]);
      if (!role.rows[0] || (role.rows[0].scope_type === 'GLOBAL' && parsed.data.scopeId) || (role.rows[0].scope_type !== 'GLOBAL' && !parsed.data.scopeId)) {
        await client.query('ROLLBACK'); return reply.code(422).send({ error: { code: 'ROLE_SCOPE_INVALID', message: 'Role or scope is invalid' } });
      }
      const inserted = await client.query<{ id: string }>(
        'INSERT INTO public.user_roles (user_id, role_id, scope_type, scope_id, granted_by, expires_at) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING id',
        [userId.data, role.rows[0].id, role.rows[0].scope_type, parsed.data.scopeId ?? null, actor, parsed.data.expiresAt ?? null],
      );
      if (!inserted.rows[0]) { await client.query('ROLLBACK'); return reply.code(409).send({ error: { code: 'ROLE_ALREADY_ASSIGNED', message: 'This role is already assigned for that scope' } }); }
      await client.query(
        "INSERT INTO public.audit_logs (actor_id,action,entity_type,entity_id,after_json,reason,correlation_id) VALUES ($1,'STAFF_ROLE_GRANTED','STAFF',$2,$3::jsonb,'Administrator granted staff role',$4)",
        [actor, userId.data, JSON.stringify({ grantId: inserted.rows[0].id, roleId: parsed.data.roleId, scopeId: parsed.data.scopeId ?? null }), request.id],
      );
      await client.query('COMMIT');
      return reply.code(201).send({ data: { grantId: inserted.rows[0].id } });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      if (error instanceof Error && error.message === 'STAFF_NOT_PROVISIONED') return reply.code(403).send({ error: { code: 'STAFF_NOT_PROVISIONED', message: 'Administrator account is not provisioned' } });
      request.log.error({ err: error }, 'Staff role assignment failed');
      return reply.code(503).send({ error: { code: 'STAFF_ROLE_ASSIGNMENT_FAILED', message: 'Could not assign staff role' } });
    } finally { client.release(); }
  });

  app.delete('/:userId/roles/:grantId', { preHandler: requirePermission(database, 'staff.manage', globalScope) }, async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'STAFF_UNAVAILABLE', message: 'Role removal is unavailable' } });
    const params = z.object({ userId: z.string().uuid(), grantId: z.string().uuid() }).safeParse(request.params);
    if (!params.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid role grant reference' } });
    const client = await database.connect();
    try {
      await client.query('BEGIN');
      const actor = await actorId(client, request.identity.issuer, request.identity.subject);
      const removed = await client.query(
        'DELETE FROM public.user_roles WHERE id=$1 AND user_id=$2 RETURNING role_id, scope_type, scope_id',
        [params.data.grantId, params.data.userId],
      );
      if (!removed.rows[0]) { await client.query('ROLLBACK'); return reply.code(404).send({ error: { code: 'ROLE_GRANT_NOT_FOUND', message: 'Role grant not found' } }); }
      await client.query(
        "INSERT INTO public.audit_logs (actor_id,action,entity_type,entity_id,before_json,reason,correlation_id) VALUES ($1,'STAFF_ROLE_REVOKED','STAFF',$2,$3::jsonb,'Administrator revoked staff role',$4)",
        [actor, params.data.userId, JSON.stringify(removed.rows[0]), request.id],
      );
      await client.query('COMMIT');
      return reply.send({ data: { revoked: true } });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      if (error instanceof Error && error.message === 'STAFF_NOT_PROVISIONED') return reply.code(403).send({ error: { code: 'STAFF_NOT_PROVISIONED', message: 'Administrator account is not provisioned' } });
      request.log.error({ err: error }, 'Staff role revocation failed');
      return reply.code(503).send({ error: { code: 'STAFF_ROLE_REVOCATION_FAILED', message: 'Could not revoke staff role' } });
    } finally { client.release(); }
  });

  app.patch('/:userId/status', { preHandler: requirePermission(database, 'staff.manage', globalScope) }, async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'STAFF_UNAVAILABLE', message: 'Staff status update is unavailable' } });
    const userId = z.string().uuid().safeParse((request.params as { userId?: string }).userId);
    const parsed = statusSchema.safeParse(request.body);
    if (!userId.success || !parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid staff status' } });
    const client = await database.connect();
    try {
      await client.query('BEGIN');
      const actor = await actorId(client, request.identity.issuer, request.identity.subject);
      if (userId.data === actor) { await client.query('ROLLBACK'); return reply.code(409).send({ error: { code: 'SELF_STATUS_CHANGE_BLOCKED', message: 'Administrators cannot change their own account status' } }); }
      const result = await client.query(
        "UPDATE public.app_users SET status=$1, updated_at=now() WHERE id=$2 AND user_type='STAFF' RETURNING id, status",
        [parsed.data.status, userId.data],
      );
      if (!result.rows[0]) { await client.query('ROLLBACK'); return reply.code(404).send({ error: { code: 'STAFF_NOT_FOUND', message: 'Staff account not found' } }); }
      await client.query('UPDATE public.staff_profiles SET status=$1, updated_at=now() WHERE user_id=$2', [parsed.data.status === 'ACTIVE' ? 'ACTIVE' : parsed.data.status === 'SUSPENDED' ? 'SUSPENDED' : 'INACTIVE', userId.data]);
      await client.query(
        "INSERT INTO public.audit_logs (actor_id,action,entity_type,entity_id,after_json,reason,correlation_id) VALUES ($1,'STAFF_STATUS_CHANGED','STAFF',$2,$3::jsonb,'Administrator changed staff account status',$4)",
        [actor, userId.data, JSON.stringify({ status: parsed.data.status }), request.id],
      );
      await client.query('COMMIT');
      return reply.send({ data: result.rows[0] });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      if (error instanceof Error && error.message === 'STAFF_NOT_PROVISIONED') return reply.code(403).send({ error: { code: 'STAFF_NOT_PROVISIONED', message: 'Administrator account is not provisioned' } });
      request.log.error({ err: error }, 'Staff status update failed');
      return reply.code(503).send({ error: { code: 'STAFF_STATUS_UPDATE_FAILED', message: 'Could not update staff account' } });
    } finally { client.release(); }
  });
};
