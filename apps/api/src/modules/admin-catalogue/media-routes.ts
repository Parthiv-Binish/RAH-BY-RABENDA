import { randomUUID } from 'node:crypto';
import { config } from '../../config.js';
import type { FastifyPluginAsync } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import { z } from 'zod';
import { requirePermission } from '../access/guards.js';
import { createMediaUploadUrl, deleteMediaObject, inspectMediaObject, mediaStorageEnabled, publicMediaUrl } from '../../infrastructure/storage/s3-media.js';
import { mediaUploadIntentSchema, mediaUpdateSchema } from './media-schemas.js';

type Options = { database: Pool | null };
const globalScope = () => ({ type: 'GLOBAL' as const });
const extensionByType: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'avif',
};

async function staffActor(client: PoolClient, identity: { issuer: string; subject: string }): Promise<string | null> {
  const result = await client.query<{ id: string }>(
    "SELECT id FROM public.app_users WHERE auth_issuer = $1 AND auth_subject = $2 AND user_type = 'STAFF' AND status = 'ACTIVE' FOR SHARE",
    [identity.issuer, identity.subject],
  );
  return result.rows[0]?.id ?? null;
}

export const productMediaAdminRoutes: FastifyPluginAsync<Options> = async (app, { database }) => {
  app.get<{ Params: { productId: string } }>('/products/:productId/media',
    { preHandler: requirePermission(database, 'catalogue.product.read', globalScope) },
    async (request, reply) => {
      if (!database) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Product media is unavailable' } });
      const productId = z.string().uuid().safeParse(request.params.productId);
      if (!productId.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid product id' } });
      const result = await database.query<{
        id: string; variantId: string | null; mediaType: string; contentType: string;
        byteSize: string; altText: string; visibility: string; uploadStatus: string;
        focalPoint: unknown; sortOrder: number; createdAt: Date; uploadedAt: Date | null;
        storageKey: string;
      }>(
        `SELECT id, variant_id AS "variantId", storage_key AS "storageKey", media_type AS "mediaType",
          content_type AS "contentType", byte_size AS "byteSize", alt_text AS "altText",
          visibility, upload_status AS "uploadStatus", focal_point AS "focalPoint",
          sort_order AS "sortOrder", created_at AS "createdAt", uploaded_at AS "uploadedAt"
         FROM public.product_media WHERE product_id = $1 AND deleted_at IS NULL
         ORDER BY sort_order, created_at`,
        [productId.data],
      );
      const data = await Promise.all(result.rows.map(async ({ storageKey, ...media }) => {
        // Only verified, explicitly public uploads may receive a browser preview URL.
        if (media.uploadStatus !== 'UPLOADED' || media.visibility !== 'PUBLIC') return { ...media, previewUrl: null };
        try { return { ...media, previewUrl: await publicMediaUrl(storageKey) }; }
        catch (error) {
          request.log.warn({ err: error, mediaId: media.id }, 'Could not create product media preview URL');
          return { ...media, previewUrl: null };
        }
      }));
      return reply.send({ data });
    });

  app.post<{ Params: { productId: string } }>('/products/:productId/media/upload-intents',
    { preHandler: requirePermission(database, 'catalogue.media.write', globalScope) },
    async (request, reply) => {
      if (!database || !request.identity) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Media upload is unavailable' } });
      if (!mediaStorageEnabled()) return reply.code(503).send({ error: { code: 'MEDIA_STORAGE_NOT_CONFIGURED', message: 'S3-compatible media storage is not configured' } });
      const productId = z.string().uuid().safeParse(request.params.productId);
      const parsed = mediaUploadIntentSchema.safeParse(request.body);
      if (!productId.success || !parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid media upload request' } });
      const key = `catalogue/products/${productId.data}/${randomUUID()}.${extensionByType[parsed.data.contentType]}`;
      let uploadUrl: string;
      try { uploadUrl = await createMediaUploadUrl(key, parsed.data.contentType); }
      catch (error) {
        request.log.error({ err: error }, 'Could not create signed media upload URL');
        return reply.code(503).send({ error: { code: 'MEDIA_STORAGE_UNAVAILABLE', message: 'Could not create a media upload URL' } });
      }
      const client = await database.connect();
      try {
        await client.query('BEGIN');
        const actorId = await staffActor(client, request.identity);
        if (!actorId) { await client.query('ROLLBACK'); return reply.code(403).send({ error: { code: 'ACTOR_NOT_PROVISIONED', message: 'Staff account is not provisioned' } }); }
        const product = await client.query<{ id: string; status: string }>(
          'SELECT id, status FROM public.products WHERE id = $1 FOR UPDATE', [productId.data],
        );
        if (!product.rows[0]) { await client.query('ROLLBACK'); return reply.code(404).send({ error: { code: 'PRODUCT_NOT_FOUND', message: 'Product not found' } }); }
        if (product.rows[0].status === 'ARCHIVED') { await client.query('ROLLBACK'); return reply.code(409).send({ error: { code: 'PRODUCT_ARCHIVED', message: 'Archived products cannot receive media' } }); }
        if (parsed.data.variantId) {
          const variant = await client.query('SELECT id FROM public.product_variants WHERE id = $1 AND product_id = $2', [parsed.data.variantId, productId.data]);
          if (!variant.rows[0]) { await client.query('ROLLBACK'); return reply.code(422).send({ error: { code: 'VARIANT_NOT_FOUND', message: 'Variant does not belong to this product' } }); }
        }
        const inserted = await client.query<{ id: string }>(
          `INSERT INTO public.product_media (product_id, variant_id, storage_key, media_type,
            content_type, byte_size, alt_text, visibility, upload_status, focal_point, sort_order, created_by)
           VALUES ($1,$2,$3,'IMAGE',$4,$5,$6,'PRIVATE','PENDING',$7::jsonb,$8,$9)
           RETURNING id`,
          [productId.data, parsed.data.variantId ?? null, key, parsed.data.contentType,
            parsed.data.byteSize, parsed.data.altText, JSON.stringify(parsed.data.focalPoint ?? {}), parsed.data.sortOrder, actorId],
        );
        const mediaId = inserted.rows[0]?.id;
        if (!mediaId) throw new Error('Media upload intent insert returned no id');
        await client.query(
          `INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, after_json, reason, correlation_id)
           VALUES ($1,'PRODUCT_MEDIA_UPLOAD_INTENT_CREATED','PRODUCT_MEDIA',$2,$3::jsonb,'Product image upload initiated',$4)`,
          [actorId, mediaId, JSON.stringify({ productId: productId.data, storageKey: key, contentType: parsed.data.contentType, byteSize: parsed.data.byteSize }), request.id],
        );
        await client.query('COMMIT');
        return reply.code(201).send({ data: { mediaId, uploadUrl, method: 'PUT',
          headers: { 'Content-Type': parsed.data.contentType }, expiresIn: config.MEDIA_UPLOAD_URL_TTL_SECONDS } });
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        request.log.error({ err: error }, 'Media upload intent failed');
        return reply.code(500).send({ error: { code: 'MEDIA_UPLOAD_INTENT_FAILED', message: 'Could not create media upload intent' } });
      } finally { client.release(); }
    });

  app.post<{ Params: { mediaId: string } }>('/media/:mediaId/complete',
    { preHandler: requirePermission(database, 'catalogue.media.write', globalScope) },
    async (request, reply) => {
      if (!database || !request.identity) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Media confirmation is unavailable' } });
      const mediaId = z.string().uuid().safeParse(request.params.mediaId);
      if (!mediaId.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid media id' } });
      const client = await database.connect();
      try {
        await client.query('BEGIN');
        const actorId = await staffActor(client, request.identity);
        if (!actorId) { await client.query('ROLLBACK'); return reply.code(403).send({ error: { code: 'ACTOR_NOT_PROVISIONED', message: 'Staff account is not provisioned' } }); }
        const found = await client.query<{ id: string; product_id: string; storage_key: string; content_type: string; byte_size: string; upload_status: string }>(
          `SELECT m.id, m.product_id, m.storage_key, m.content_type, m.byte_size::text, m.upload_status
           FROM public.product_media m JOIN public.products p ON p.id = m.product_id
           WHERE m.id = $1 AND m.deleted_at IS NULL FOR UPDATE OF m, p`,
          [mediaId.data],
        );
        const media = found.rows[0];
        if (!media) { await client.query('ROLLBACK'); return reply.code(404).send({ error: { code: 'MEDIA_NOT_FOUND', message: 'Media record not found' } }); }
        if (media.upload_status !== 'PENDING') { await client.query('ROLLBACK'); return reply.code(409).send({ error: { code: 'MEDIA_NOT_PENDING', message: 'Media is not awaiting upload confirmation' } }); }
        const object = await inspectMediaObject(media.storage_key);
        if (object.contentType !== media.content_type || object.detectedContentType !== media.content_type
          || object.contentLength !== Number(media.byte_size) || !object.contentLength || object.contentLength > 10 * 1024 * 1024) {
          await client.query("UPDATE public.product_media SET upload_status = 'FAILED' WHERE id = $1", [media.id]);
          await client.query(
            `INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, after_json, reason, correlation_id)
             VALUES ($1,'PRODUCT_MEDIA_UPLOAD_REJECTED','PRODUCT_MEDIA',$2,$3::jsonb,'Uploaded object failed validation',$4)`,
            [actorId, media.id, JSON.stringify({ expectedType: media.content_type, actualType: object.detectedContentType,
              expectedBytes: media.byte_size, actualBytes: object.contentLength }), request.id],
          );
          await client.query('COMMIT');
          try {
            await deleteMediaObject(media.storage_key);
            await database.query('UPDATE public.product_media SET object_deleted_at = now() WHERE id = $1', [media.id]);
          } catch (error) { request.log.warn({ err: error, mediaId: media.id }, 'Rejected media object cleanup failed'); }
          return reply.code(422).send({ error: { code: 'MEDIA_OBJECT_MISMATCH', message: 'Uploaded image type or size does not match the upload intent' } });
        }
        await client.query(
          `UPDATE public.product_media SET upload_status = 'UPLOADED', visibility = 'PUBLIC', uploaded_at = now()
           WHERE id = $1`,
          [media.id],
        );
        await client.query(
          `UPDATE public.products SET updated_by = $2,
            status = CASE WHEN status = 'ACTIVE' THEN 'IN_REVIEW' ELSE status END,
            approved_by = NULL, approved_at = NULL, updated_at = now()
           WHERE id = $1`,
          [media.product_id, actorId],
        );
        await client.query(
          `INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, after_json, reason, correlation_id)
           VALUES ($1,'PRODUCT_MEDIA_UPLOADED','PRODUCT_MEDIA',$2,$3::jsonb,'Product image upload verified',$4)`,
          [actorId, media.id, JSON.stringify({ productId: media.product_id, contentType: media.content_type, byteSize: media.byte_size }), request.id],
        );
        await client.query('COMMIT');
        return reply.send({ data: { mediaId: media.id, uploadStatus: 'UPLOADED', visibility: 'PUBLIC' } });
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        request.log.error({ err: error }, 'Media upload confirmation failed');
        return reply.code(502).send({ error: { code: 'MEDIA_CONFIRMATION_FAILED', message: 'Could not verify the uploaded image' } });
      } finally { client.release(); }
    });

  app.patch<{ Params: { mediaId: string } }>('/media/:mediaId',
    { preHandler: requirePermission(database, 'catalogue.media.write', globalScope) },
    async (request, reply) => {
      if (!database || !request.identity) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Media editing is unavailable' } });
      const mediaId = z.string().uuid().safeParse(request.params.mediaId);
      const parsed = mediaUpdateSchema.safeParse(request.body);
      if (!mediaId.success || !parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid media update' } });
      const client = await database.connect();
      try {
        await client.query('BEGIN');
        const actorId = await staffActor(client, request.identity);
        if (!actorId) { await client.query('ROLLBACK'); return reply.code(403).send({ error: { code: 'ACTOR_NOT_PROVISIONED', message: 'Staff account is not provisioned' } }); }
        const found = await client.query<{ id: string; product_id: string; alt_text: string; sort_order: number; focal_point: unknown; upload_status: string }>(
          'SELECT id, product_id, alt_text, sort_order, focal_point, upload_status FROM public.product_media WHERE id = $1 AND deleted_at IS NULL FOR UPDATE',
          [mediaId.data],
        );
        const media = found.rows[0];
        if (!media) { await client.query('ROLLBACK'); return reply.code(404).send({ error: { code: 'MEDIA_NOT_FOUND', message: 'Media record not found' } }); }
        if (media.upload_status !== 'UPLOADED') { await client.query('ROLLBACK'); return reply.code(409).send({ error: { code: 'MEDIA_NOT_EDITABLE', message: 'Only verified uploads can be reordered or edited' } }); }
        const updated = await client.query(
          `UPDATE public.product_media SET
            alt_text = COALESCE($2,alt_text), sort_order = COALESCE($3,sort_order),
            focal_point = CASE WHEN $4 THEN $5::jsonb ELSE focal_point END
           WHERE id = $1
           RETURNING id, alt_text AS "altText", sort_order AS "sortOrder", focal_point AS "focalPoint"`,
          [media.id, parsed.data.altText ?? null, parsed.data.sortOrder ?? null,
            Object.hasOwn(parsed.data,'focalPoint'), JSON.stringify(parsed.data.focalPoint ?? {})],
        );
        await client.query(
          `UPDATE public.products SET updated_by = $2,
            status = CASE WHEN status = 'ACTIVE' THEN 'IN_REVIEW' ELSE status END,
            approved_by = NULL, approved_at = NULL, updated_at = now()
           WHERE id = $1`,
          [media.product_id, actorId],
        );
        await client.query(
          `INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, before_json, after_json, reason, correlation_id)
           VALUES ($1,'PRODUCT_MEDIA_UPDATED','PRODUCT_MEDIA',$2,$3::jsonb,$4::jsonb,'Product media metadata updated',$5)`,
          [actorId, media.id, JSON.stringify({ altText: media.alt_text, sortOrder: media.sort_order, focalPoint: media.focal_point }),
            JSON.stringify(updated.rows[0]), request.id],
        );
        await client.query('COMMIT');
        return reply.send({ data: updated.rows[0] });
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        request.log.error({ err: error }, 'Media metadata update failed');
        return reply.code(500).send({ error: { code: 'MEDIA_UPDATE_FAILED', message: 'Could not update product media' } });
      } finally { client.release(); }
    });

  app.delete<{ Params: { mediaId: string } }>('/media/:mediaId',
    { preHandler: requirePermission(database, 'catalogue.media.write', globalScope) },
    async (request, reply) => {
      if (!database || !request.identity) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Media deletion is unavailable' } });
      const mediaId = z.string().uuid().safeParse(request.params.mediaId);
      if (!mediaId.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid media id' } });
      const client = await database.connect();
      let storageKey: string | null = null;
      try {
        await client.query('BEGIN');
        const actorId = await staffActor(client, request.identity);
        if (!actorId) { await client.query('ROLLBACK'); return reply.code(403).send({ error: { code: 'ACTOR_NOT_PROVISIONED', message: 'Staff account is not provisioned' } }); }
        const found = await client.query<{ id: string; product_id: string; storage_key: string; upload_status: string }>(
          'SELECT id, product_id, storage_key, upload_status FROM public.product_media WHERE id = $1 AND deleted_at IS NULL FOR UPDATE',
          [mediaId.data],
        );
        const media = found.rows[0];
        if (!media) { await client.query('ROLLBACK'); return reply.code(404).send({ error: { code: 'MEDIA_NOT_FOUND', message: 'Media record not found' } }); }
        storageKey = media.storage_key;
        await client.query(
          `UPDATE public.product_media SET upload_status = 'DELETED', visibility = 'PRIVATE', deleted_at = now()
           WHERE id = $1`,
          [media.id],
        );
        await client.query(
          `UPDATE public.products SET updated_by = $2,
            status = CASE WHEN status = 'ACTIVE' THEN 'IN_REVIEW' ELSE status END,
            approved_by = NULL, approved_at = NULL, updated_at = now()
           WHERE id = $1`,
          [media.product_id, actorId],
        );
        await client.query(
          `INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, after_json, reason, correlation_id)
           VALUES ($1,'PRODUCT_MEDIA_DELETED','PRODUCT_MEDIA',$2,$3::jsonb,'Product image removed',$4)`,
          [actorId, media.id, JSON.stringify({ productId: media.product_id, previousStatus: media.upload_status }), request.id],
        );
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        request.log.error({ err: error }, 'Media deletion failed');
        return reply.code(500).send({ error: { code: 'MEDIA_DELETE_FAILED', message: 'Could not remove media' } });
      } finally { client.release(); }
      if (storageKey && mediaStorageEnabled()) {
        try {
          await deleteMediaObject(storageKey);
          await database.query('UPDATE public.product_media SET object_deleted_at = now() WHERE id = $1', [mediaId.data]);
        } catch (error) { request.log.warn({ err: error, mediaId: mediaId.data }, 'Media object cleanup failed; background cleanup will retry'); }
      }
      return reply.send({ data: { mediaId: mediaId.data, uploadStatus: 'DELETED' } });
    });
};
