import { createDatabasePool } from '../infrastructure/database/pool.js';
import { deleteMediaObject, mediaStorageEnabled } from '../infrastructure/storage/s3-media.js';

const database = createDatabasePool();
if (!database) throw new Error('DATABASE_URL is required for product media cleanup');

try {
  if (!mediaStorageEnabled()) {
    process.stdout.write('Product media cleanup skipped: object storage is not configured\\n');
  } else {
    const client = await database.connect();
    try {
      await client.query('BEGIN');
      const stale = await client.query<{ id: string; storage_key: string; upload_status: string }>(
        `SELECT id, storage_key, upload_status
         FROM public.product_media
         WHERE object_deleted_at IS NULL AND (
           (upload_status IN ('PENDING','FAILED') AND created_at < now() - interval '24 hours')
           OR (upload_status = 'DELETED' AND deleted_at < now() - interval '1 hour')
         )
         ORDER BY created_at
         LIMIT 100
         FOR UPDATE SKIP LOCKED`,
      );
      let cleaned = 0;
      let deferred = 0;
      for (const media of stale.rows) {
        try {
          await deleteMediaObject(media.storage_key);
        } catch (error) {
          deferred += 1;
          process.stderr.write(`Media object cleanup deferred for ${media.id}: ${error instanceof Error ? error.message : 'storage error'}\\n`);
          continue;
        }
        await client.query(
          `UPDATE public.product_media SET upload_status = 'DELETED', visibility = 'PRIVATE',
            deleted_at = COALESCE(deleted_at, now()), object_deleted_at = now()
           WHERE id = $1`,
          [media.id],
        );
        await client.query(
          `INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, after_json, reason)
           VALUES (NULL,'PRODUCT_MEDIA_OBJECT_CLEANED','PRODUCT_MEDIA',$1,$2::jsonb,'Expired or deleted media object cleanup')`,
          [media.id, JSON.stringify({ previousStatus: media.upload_status })],
        );
        cleaned += 1;
      }
      await client.query('COMMIT');
      process.stdout.write(`Product media cleanup complete: ${cleaned} cleaned, ${deferred} deferred\\n`);
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally { client.release(); }
  }
} finally { await database.end(); }
