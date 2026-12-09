import { createClient, type RedisClientType } from 'redis';
import { config } from '../../config.js';

export function createRedisClient(): RedisClientType | null {
  if (!config.REDIS_URL) return null;
  return createClient({ url: config.REDIS_URL, socket: { connectTimeout: 5_000 } });
}
