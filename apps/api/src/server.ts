import { buildApp } from './app.js';
import { config } from './config.js';
const app = await buildApp();
try { await app.listen({ host: config.HOST, port: config.PORT }); } catch (error) { app.log.error({ err: error }, 'API failed to start'); process.exitCode = 1; }
const shutdown = async (signal: string) => { app.log.info({ signal }, 'Shutting down gracefully'); await app.close(); };
process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));
