import { createHash } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { RedisClientType } from 'redis';

type BucketPolicy = { limit: number; windowSeconds: number };
type Counter = { count: number; resetAt: number };

const GENERAL: BucketPolicy = { limit: 300, windowSeconds: 60 };
const AUTH: BucketPolicy = { limit: 20, windowSeconds: 60 };
const OTP: BucketPolicy = { limit: 5, windowSeconds: 300 };
const memoryCounters = new Map<string, Counter>();

function policyFor(request: FastifyRequest): BucketPolicy {
  const path = request.url.split('?', 1)[0] ?? '/';
  if (/\/(otp|verification-code)(\/|$)/i.test(path)) return OTP;
  if (/\/(auth|login|signup|register|password-reset|password\/forgot)(\/|$)/i.test(path)) return AUTH;
  return GENERAL;
}

function clientKey(request: FastifyRequest): string {
  // Fastify's request.ip is derived from the socket unless a trusted proxy is configured.
  const identity = request.identity?.subject ?? request.ip ?? 'unknown';
  const route = request.routeOptions.url ?? request.url.split('?', 1)[0] ?? '/';
  return createHash('sha256').update(identity).digest('hex').slice(0, 32) + ':' + route;
}

export function createRateLimitHook(redis: RedisClientType | null, production: boolean) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const path = request.url.split('?', 1)[0] ?? '/';
    if (path === '/health/live' || path === '/health/ready') return;
    const policy = policyFor(request);
    const key = `rah:ratelimit:${clientKey(request)}:${policy.windowSeconds}`;
    let count: number;
    let ttl: number;
    if (redis?.isOpen) {
      try {
        count = await redis.incr(key);
        if (count === 1) await redis.expire(key, policy.windowSeconds);
        ttl = await redis.ttl(key);
        if (ttl <= 0) {
          await redis.expire(key, policy.windowSeconds);
          ttl = policy.windowSeconds;
        }
        ttl = Math.max(1, ttl);
      } catch (error) {
        request.log.error({ err: error }, 'Rate-limit store unavailable');
        if (production) return reply.code(503).send({ error: { code: 'RATE_LIMIT_UNAVAILABLE', message: 'Request protection is temporarily unavailable' } });
        ({ count, ttl } = incrementMemory(key, policy));
      }
    } else {
      if (production) return reply.code(503).send({ error: { code: 'RATE_LIMIT_UNAVAILABLE', message: 'Request protection is temporarily unavailable' } });
      ({ count, ttl } = incrementMemory(key, policy));
    }
    reply.header('RateLimit-Limit', String(policy.limit));
    reply.header('RateLimit-Remaining', String(Math.max(0, policy.limit - count!)));
    reply.header('RateLimit-Reset', String(ttl!));
    if (count! > policy.limit) {
      reply.header('Retry-After', String(ttl!));
      return reply.code(429).send({ error: { code: 'RATE_LIMITED', message: 'Too many requests. Please try again later.' } });
    }
  };
}

function incrementMemory(key: string, policy: BucketPolicy): { count: number; ttl: number } {
  const now = Date.now();
  let bucket = memoryCounters.get(key);
  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + policy.windowSeconds * 1000 };
    memoryCounters.set(key, bucket);
  }
  bucket.count += 1;
  if (memoryCounters.size > 10_000) {
    for (const [entry, value] of memoryCounters) if (value.resetAt <= now) memoryCounters.delete(entry);
    if (memoryCounters.size > 10_000) memoryCounters.clear();
  }
  return { count: bucket.count, ttl: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)) };
}

export function resetRateLimitMemoryForTests(): void {
  memoryCounters.clear();
}
