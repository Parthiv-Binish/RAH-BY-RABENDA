import { createDatabasePool } from '../infrastructure/database/pool.js';

const database = createDatabasePool();
if (!database) throw new Error('DATABASE_URL is required for idempotency retention job');

try {
  const client = await database.connect();
  try {
    await client.query('BEGIN');
    const deleted = await client.query<{ id: string }>(
      `DELETE FROM public.idempotency_records
       WHERE id IN (
         SELECT id FROM public.idempotency_records
         WHERE expires_at <= now()
         ORDER BY expires_at
         LIMIT 500
         FOR UPDATE SKIP LOCKED
       )
       RETURNING id`,
    );
    await client.query('COMMIT');
    process.stdout.write(`Expired idempotency records deleted: ${deleted.rowCount ?? 0}\\n`);
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally { client.release(); }
} finally { await database.end(); }
