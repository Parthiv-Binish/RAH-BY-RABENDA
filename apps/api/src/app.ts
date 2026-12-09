import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import { config } from './config.js';
export async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({ logger: { level: process.env.LOG_LEVEL ?? (config.NODE_ENV === 'production' ? 'info' : 'debug'), redact: { paths: ['req.headers.authorization','req.headers.cookie','res.headers.set-cookie'], censor: '[REDACTED]' } }, trustProxy: false, bodyLimit: 1_048_576 });
  await app.register(cors, { origin: config.WEB_BASE_URL, credentials: true, methods: ['GET','POST','PUT','PATCH','DELETE','OPTIONS'] });
  app.get('/health/live', async () => ({ status: 'ok', service: 'rah-api', timestamp: new Date().toISOString() }));
  app.get('/health/ready', async (_request, reply) => reply.code(503).send({ status: 'not_ready', dependencies: { database: 'not-configured', queue: 'not-configured' } }));
  app.setNotFoundHandler(async (_request, reply) => reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'Route not found' } }));
  app.setErrorHandler(async (error, request, reply) => { request.log.error({ err: error }, 'Unhandled request error'); const statusCode = error.statusCode && error.statusCode >= 400 ? error.statusCode : 500; return reply.code(statusCode).send({ error: { code: statusCode >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR', message: statusCode >= 500 ? 'An unexpected error occurred' : error.message } }); });
  return app;
}
