import type { Pool } from 'pg';
import type { preHandlerHookHandler } from 'fastify';
import { hasPermission, type AccessScope, type PermissionGrant } from './authorization.js';
import { requireIdentity } from '../identity/oidc.js';

type GrantRow = { permission: string; scope_type: 'GLOBAL' | 'STORE' | 'WAREHOUSE'; scope_id: string | null; expires_at: Date | null };

export function requirePermission(
  database: Pool | null,
  permission: string,
  resolveScope: (request: Parameters<preHandlerHookHandler>[0]) => AccessScope,
): preHandlerHookHandler {
  return async (request, reply) => {
    await requireIdentity.call(request.server, request, reply);
    if (reply.sent) return;
    if (!request.identity) return reply.code(401).send({ error: { code: 'UNAUTHENTICATED', message: 'Authentication required' } });
    if (!request.identity.amr.includes('mfa')) return reply.code(403).send({ error: { code: 'MFA_REQUIRED', message: 'Multi-factor authentication is required for staff operations' } });
    if (!database) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Access control is temporarily unavailable' } });
    try {
      const result = await database.query<GrantRow>(
        `SELECT p.code AS permission, ur.scope_type, ur.scope_id, ur.expires_at
         FROM public.user_roles ur
         JOIN public.app_users u ON u.id = ur.user_id
         JOIN public.roles r ON r.id = ur.role_id AND r.scope_type = ur.scope_type
         JOIN public.role_permissions rp ON rp.role_id = r.id
         JOIN public.permissions p ON p.id = rp.permission_id
         WHERE u.auth_subject = $1 AND u.auth_issuer = $2 AND u.user_type = 'STAFF' AND u.status = 'ACTIVE'
           AND p.code = $3 AND (ur.expires_at IS NULL OR ur.expires_at > now())`,
        [request.identity.subject, request.identity.issuer, permission],
      );
      const grants: PermissionGrant[] = result.rows.map((row) => ({
        permission: row.permission,
        scopeType: row.scope_type,
        scopeId: row.scope_id,
        expiresAt: row.expires_at?.toISOString() ?? null,
      }));
      if (!hasPermission(grants, permission, resolveScope(request))) {
        return reply.code(403).send({ error: { code: 'FORBIDDEN', message: 'You do not have permission to perform this action' } });
      }
    } catch (error) {
      request.log.error({ err: error, permission }, 'Permission evaluation failed');
      return reply.code(503).send({ error: { code: 'ACCESS_CONTROL_UNAVAILABLE', message: 'Access control is temporarily unavailable' } });
    }
  };
}
