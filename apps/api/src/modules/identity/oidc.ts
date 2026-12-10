import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { preHandlerAsyncHookHandler } from 'fastify';
import { config } from '../../config.js';

export type VerifiedIdentity = { subject: string; issuer: string; amr: string[]; acr: string | null; email?: string; emailVerified?: boolean };
let remoteJwks: ReturnType<typeof createRemoteJWKSet> | undefined;

export const requireIdentity: preHandlerAsyncHookHandler = async (request, reply) => {
  const authorization = request.headers.authorization;
  if (!authorization?.startsWith('Bearer ')) {
    return reply.code(401).send({ error: { code: 'UNAUTHENTICATED', message: 'Authentication required' } });
  }
  if (!config.OIDC_ISSUER_URL || !config.OIDC_JWKS_URL || !config.OIDC_AUDIENCE) {
    return reply.code(503).send({ error: { code: 'AUTH_NOT_CONFIGURED', message: 'Authentication provider is not configured' } });
  }
  try {
    remoteJwks ??= createRemoteJWKSet(new URL(config.OIDC_JWKS_URL));
    const { payload } = await jwtVerify(authorization.slice(7), remoteJwks, {
      issuer: config.OIDC_ISSUER_URL,
      audience: config.OIDC_AUDIENCE,
      algorithms: ['RS256', 'ES256'],
    });
    if (!payload.sub) throw new Error('Token subject missing');
    const amr = Array.isArray(payload.amr) ? payload.amr.filter((value): value is string => typeof value === 'string') : [];
    const acr = typeof payload.acr === 'string' ? payload.acr : null;
    const email = typeof payload.email === 'string' && /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(payload.email) ? payload.email : undefined;
    const emailVerified = payload.email_verified === true;
    request.identity = { subject: payload.sub, issuer: config.OIDC_ISSUER_URL, amr, acr, ...(email ? { email } : {}), emailVerified };
  } catch {
    return reply.code(401).send({ error: { code: 'INVALID_TOKEN', message: 'Authentication token is invalid or expired' } });
  }
};
