import { createHash } from 'node:crypto';
import { createClient } from 'redis';

type LimitResult = { allowed: true } | { allowed: false; available: true; retryAfterSeconds: number } | { allowed: false; available: false };
type Counter = { count: number; resetAt: number };
const memory = new Map<string, Counter>();
type EmptyRedisExtensions = Record<string, never>;
type StorefrontRedisClient = ReturnType<typeof createClient<EmptyRedisExtensions, EmptyRedisExtensions, EmptyRedisExtensions, 3, EmptyRedisExtensions>>;
let redisClient: StorefrontRedisClient | undefined;
let redisConnectPromise: Promise<void> | undefined;

const incrementScript = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
local ttl = redis.call('TTL', KEYS[1])
return { count, ttl }
`;

function clientAddress(request: Request): string | null {
  const trusted = request.headers.get('x-real-ip')?.trim();
  if (trusted) return trusted;
  if (process.env.NODE_ENV !== 'production') {
    return request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local-development';
  }
  return null;
}

async function getRedisClient(): Promise<StorefrontRedisClient> {
  const url = process.env.REDIS_URL;
  if (!url) throw new Error('REDIS_URL is required for production storefront authentication limits');
  if (!redisClient) {
    const client = createClient<EmptyRedisExtensions, EmptyRedisExtensions, EmptyRedisExtensions, 3, EmptyRedisExtensions>({ url, socket: { connectTimeout: 2_000 }, disableOfflineQueue: true });
    client.on('error', () => undefined);
    redisClient = client;
    redisConnectPromise = client.connect().then(() => undefined).catch((error: unknown) => {
      redisClient = undefined;
      redisConnectPromise = undefined;
      throw error;
    });
  }
  await redisConnectPromise;
  if (!redisClient) throw new Error('Redis connection is unavailable');
  return redisClient;
}

async function redisCounter(key: string, windowSeconds: number): Promise<{ count: number; ttl: number }> {
  const client = await getRedisClient();
  const result = await client.eval(incrementScript, { keys: [key], arguments: [String(windowSeconds)] });
  if (!Array.isArray(result) || result.length < 2) throw new Error('Invalid Redis rate-limit response');
  return { count: Number(result[0]), ttl: Math.max(1, Number(result[1])) };
}

function memoryCounter(key: string, windowSeconds: number): { count: number; ttl: number } {
  const now = Date.now();
  for (const [entry, value] of memory) if (value.resetAt <= now) memory.delete(entry);
  if (memory.size > 10_000) {
    const oldest = memory.keys().next().value;
    if (oldest) memory.delete(oldest);
  }
  const current = memory.get(key);
  if (!current || current.resetAt <= now) {
    memory.set(key, { count: 1, resetAt: now + windowSeconds * 1000 });
    return { count: 1, ttl: windowSeconds };
  }
  current.count += 1;
  return { count: current.count, ttl: Math.max(1, Math.ceil((current.resetAt - now) / 1000)) };
}

export async function checkStorefrontAuthRateLimit(
  request: Request,
  scope: 'customer-login' | 'staff-login' | 'oidc-callback',
  limit: number,
  windowSeconds: number,
): Promise<LimitResult> {
  const address = clientAddress(request);
  if (!address) return { allowed: false, available: false };
  const digest = createHash('sha256').update(address).digest('hex');
  const key = `rah:storefront-auth:${scope}:${digest}`;
  try {
    const counter = process.env.NODE_ENV === 'production'
      ? await redisCounter(key, windowSeconds)
      : memoryCounter(key, windowSeconds);
    if (counter.count <= limit) return { allowed: true };
    return { allowed: false, available: true, retryAfterSeconds: counter.ttl };
  } catch {
    if (process.env.NODE_ENV === 'production') return { allowed: false, available: false };
    const counter = memoryCounter(key, windowSeconds);
    return counter.count <= limit
      ? { allowed: true }
      : { allowed: false, available: true, retryAfterSeconds: counter.ttl };
  }
}

export function resetStorefrontAuthRateLimitForTests(): void {
  memory.clear();
}
