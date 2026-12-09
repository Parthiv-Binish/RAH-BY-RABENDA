import type { VerifiedIdentity } from '../modules/identity/oidc.js';

declare module 'fastify' {
  interface FastifyRequest {
    identity: VerifiedIdentity | null;
  }
}
