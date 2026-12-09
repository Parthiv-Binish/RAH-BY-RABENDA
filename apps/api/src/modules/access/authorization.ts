export type AccessScope = { type: 'GLOBAL' } | { type: 'STORE' | 'WAREHOUSE'; id: string };
export type PermissionGrant = { permission: string; scopeType: AccessScope['type']; scopeId: string | null; expiresAt?: string | null };

/** Global grants apply everywhere; scoped grants require an exact matching resource scope. */
export function hasPermission(
  grants: readonly PermissionGrant[],
  permission: string,
  requestedScope: AccessScope,
  now = new Date(),
): boolean {
  return grants.some((grant) => {
    if (grant.permission !== permission) return false;
    if (grant.expiresAt && new Date(grant.expiresAt).getTime() <= now.getTime()) return false;
    if (grant.scopeType === 'GLOBAL') return grant.scopeId === null;
    if (requestedScope.type === 'GLOBAL') return false;
    return requestedScope.type === grant.scopeType && grant.scopeId === requestedScope.id;
  });
}
