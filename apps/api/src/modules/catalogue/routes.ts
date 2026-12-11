import type { FastifyPluginAsync } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { decodeProductCursor, encodeProductCursor } from './cursor.js';
import { publicMediaUrl } from '../../infrastructure/storage/s3-media.js';

type Options = { database: Pool | null };
const listQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  category: z.string().trim().max(100).optional(),
  department: z.string().trim().max(32).transform((value) => value.toUpperCase()).optional(),
  limit: z.coerce.number().int().min(1).max(48).default(24),
  cursor: z.string().max(512).optional(),
});

export const catalogueRoutes: FastifyPluginAsync<Options> = async (app, { database }) => {
  app.get('/categories', async (_request, reply) => {
    if (!database) return reply.code(503).send({ error: { code: 'CATALOGUE_UNAVAILABLE', message: 'Catalogue is temporarily unavailable' } });
    try {
      const result = await database.query(
        `SELECT c.id, c.name, c.slug, c.parent_id AS "parentId", d.code AS "departmentCode"
         FROM public.categories c LEFT JOIN public.departments d ON d.id = c.department_id
         WHERE c.active = true ORDER BY d.sort_order NULLS LAST, c.sort_order, c.name`,
      );
      return reply.header('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300').send({ data: result.rows });
    } catch (error) {
      app.log.error({ err: error }, 'Failed to read catalogue categories');
      return reply.code(503).send({ error: { code: 'CATALOGUE_UNAVAILABLE', message: 'Catalogue is temporarily unavailable' } });
    }
  });

  app.get('/products', async (request, reply) => {
    if (!database) return reply.code(503).send({ error: { code: 'CATALOGUE_UNAVAILABLE', message: 'Catalogue is temporarily unavailable' } });
    const parsed = listQuerySchema.safeParse(request.query);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid catalogue filters' } });
    const { q = null, category = null, department = null, limit, cursor: rawCursor } = parsed.data;
    const cursor = rawCursor ? decodeProductCursor(rawCursor) : null;
    if (rawCursor && !cursor) return reply.code(400).send({ error: { code: 'INVALID_CURSOR', message: 'Catalogue cursor is invalid' } });
    try {
      const result = await database.query(
        `SELECT p.id, p.slug, p.name, p.description, b.name AS brand,
          featured_price.amount_minor AS "priceMinor",
          price_history.lowest_prior_30_days_minor AS "lowestPrior30DaysMinor",
          'INR' AS currency,
          COALESCE((SELECT json_agg(json_build_object('name', c.name, 'slug', c.slug))
            FROM public.product_category_map pcm JOIN public.categories c ON c.id = pcm.category_id
            WHERE pcm.product_id = p.id AND c.active = true), '[]'::json) AS categories,
          COALESCE((SELECT json_agg(json_build_object('storageKey', pm.storage_key, 'altText', pm.alt_text)
            ORDER BY pm.sort_order, pm.id)
            FROM public.product_media pm
            WHERE pm.product_id = p.id AND pm.visibility = 'PUBLIC'
              AND pm.upload_status = 'UPLOADED' AND pm.deleted_at IS NULL), '[]'::json) AS mediaKeys,
          p.created_at AS "createdAt"
         FROM public.products p
         LEFT JOIN public.brands b ON b.id = p.brand_id
         LEFT JOIN LATERAL (
           SELECT current_price.variant_id, current_price.amount_minor, current_price.effective_from
           FROM (
             SELECT DISTINCT ON (pp.variant_id) pp.variant_id, pp.amount_minor, pp.effective_from
             FROM public.product_variants pv
             JOIN public.product_prices pp ON pp.variant_id = pv.id AND pp.approved_at IS NOT NULL
             WHERE pv.product_id = p.id AND pv.status = 'ACTIVE'
               AND pp.effective_from <= now() AND (pp.effective_to IS NULL OR pp.effective_to > now())
             ORDER BY pp.variant_id, pp.effective_from DESC
           ) current_price
           ORDER BY current_price.amount_minor ASC, current_price.variant_id
           LIMIT 1
         ) featured_price ON true
         LEFT JOIN LATERAL (
           SELECT MIN(history.amount_minor) AS lowest_prior_30_days_minor
           FROM public.product_prices history
           WHERE history.variant_id = featured_price.variant_id
             AND history.approved_at IS NOT NULL
             AND history.effective_from < featured_price.effective_from
             AND (history.effective_to IS NULL OR history.effective_to > featured_price.effective_from - interval '30 days')
         ) price_history ON true
         WHERE p.status = 'ACTIVE'
           AND ($1::text IS NULL OR p.name ILIKE '%' || $1 || '%' OR p.product_code ILIKE '%' || $1 || '%')
           AND ($2::text IS NULL OR EXISTS (SELECT 1 FROM public.product_category_map pcm JOIN public.categories c ON c.id = pcm.category_id WHERE pcm.product_id = p.id AND c.slug = $2 AND c.active = true))
           AND ($3::text IS NULL OR EXISTS (SELECT 1 FROM public.product_category_map pcm JOIN public.categories c ON c.id = pcm.category_id JOIN public.departments d ON d.id = c.department_id WHERE pcm.product_id = p.id AND d.code = $3 AND d.active = true))
           AND ($4::timestamptz IS NULL OR (p.created_at, p.id) < ($4::timestamptz, $5::uuid))
         ORDER BY p.created_at DESC, p.id DESC LIMIT $6`,
        [q, category, department, cursor?.createdAt ?? null, cursor?.id ?? null, limit + 1],
      );
      const hasMore = result.rows.length > limit;
      const rows = result.rows.slice(0, limit);
      const last = rows.at(-1) as { createdAt?: Date; id?: string } | undefined;
      const nextCursor = hasMore && last?.createdAt && last.id
        ? encodeProductCursor({ createdAt: new Date(last.createdAt).toISOString(), id: last.id })
        : null;
      const data = await Promise.all(rows.map(async (row) => {
        const mediaKeys = Array.isArray(row.mediaKeys) ? row.mediaKeys as { storageKey: string; altText: string }[] : [];
        const media = await Promise.all(mediaKeys.map(async (item) => ({
          url: await publicMediaUrl(item.storageKey).catch(() => null),
          altText: item.altText,
        })));
        const { mediaKeys: _mediaKeys, ...product } = row;
        return { ...product, media: media.filter((item) => item.url) };
      }));
      return reply.header('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=120').send({ data, page: { limit, nextCursor } });
    } catch (error) {
      app.log.error({ err: error }, 'Failed to read catalogue products');
      return reply.code(503).send({ error: { code: 'CATALOGUE_UNAVAILABLE', message: 'Catalogue is temporarily unavailable' } });
    }
  });

  app.get<{ Params: { slug: string } }>('/products/:slug', async (request, reply) => {
    if (!database) return reply.code(503).send({ error: { code: 'CATALOGUE_UNAVAILABLE', message: 'Catalogue is temporarily unavailable' } });
    try {
      const productResult = await database.query(
        `SELECT p.id, p.product_code AS "productCode", p.slug, p.name, p.description,
          b.name AS brand, p.seo_title AS "seoTitle", p.seo_description AS "seoDescription"
         FROM public.products p LEFT JOIN public.brands b ON b.id = p.brand_id
         WHERE p.slug = $1 AND p.status = 'ACTIVE' LIMIT 1`,
        [request.params.slug],
      );
      const product = productResult.rows[0];
      if (!product) return reply.code(404).send({ error: { code: 'PRODUCT_NOT_FOUND', message: 'Product not found' } });
      const [categories, productAttributes, variants, media] = await Promise.all([
        database.query(
          `SELECT c.name, c.slug FROM public.product_category_map pcm JOIN public.categories c ON c.id = pcm.category_id
           WHERE pcm.product_id = $1 AND c.active = true ORDER BY pcm.is_primary DESC, c.name`, [product.id],
        ),
        database.query(
          `SELECT ad.code, ad.label,
            COALESCE(av.label, pav.value_text, pav.value_number::text, pav.value_boolean::text, pav.value_date::text) AS value
           FROM public.product_attribute_values pav
           JOIN public.attribute_definitions ad ON ad.id = pav.attribute_id
           LEFT JOIN public.attribute_values av ON av.id = pav.attribute_value_id
           WHERE pav.product_id = $1 ORDER BY ad.sort_order, ad.label`,
          [product.id],
        ),
        database.query(
          `SELECT pv.id, pv.sku, pv.variant_name AS "variantName", pv.weight_g AS "weightG",
            current_price.amount_minor AS "priceMinor",
          prior_price.lowest_prior_30_days_minor AS "lowestPrior30DaysMinor",
            COALESCE((SELECT json_agg(json_build_object('code', ad.code, 'label', ad.label, 'value', COALESCE(av.label, vav.value_text, vav.value_number::text, vav.value_boolean::text, vav.value_date::text)))
              FROM public.variant_attribute_values vav JOIN public.attribute_definitions ad ON ad.id = vav.attribute_id
              LEFT JOIN public.attribute_values av ON av.id = vav.attribute_value_id
              WHERE vav.variant_id = pv.id), '[]'::json) AS attributes
           FROM public.product_variants pv
           LEFT JOIN LATERAL (
             SELECT pp.amount_minor, pp.effective_from FROM public.product_prices pp
             WHERE pp.variant_id = pv.id AND pp.approved_at IS NOT NULL
               AND pp.effective_from <= now() AND (pp.effective_to IS NULL OR pp.effective_to > now())
             ORDER BY pp.effective_from DESC LIMIT 1
           ) current_price ON true
           LEFT JOIN LATERAL (
             SELECT MIN(history.amount_minor) AS lowest_prior_30_days_minor
             FROM public.product_prices history
             WHERE history.variant_id = pv.id AND history.approved_at IS NOT NULL
               AND history.effective_from < current_price.effective_from
               AND (history.effective_to IS NULL OR history.effective_to > current_price.effective_from - interval '30 days')
           ) prior_price ON true
           WHERE pv.product_id = $1 AND pv.status = 'ACTIVE' ORDER BY pv.sku`, [product.id],
        ),
        database.query(
          `SELECT id, storage_key AS "storageKey", media_type AS "mediaType", alt_text AS "altText", sort_order AS "sortOrder"
           FROM public.product_media WHERE product_id = $1 AND visibility = 'PUBLIC' AND upload_status = 'UPLOADED' AND deleted_at IS NULL ORDER BY sort_order`, [product.id],
        ),
      ]);
      const mediaItems = await Promise.all(media.rows.map(async (item) => {
        let url: string | null = null;
        try { url = await publicMediaUrl(item.storageKey as string); }
        catch (error) { app.log.warn({ err: error, mediaId: item.id }, 'Public media URL is not configured'); }
        return { id: item.id, mediaType: item.mediaType, altText: item.altText, sortOrder: item.sortOrder, url };
      }));
      return reply.header('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=120').send({ data: { ...product, categories: categories.rows, attributes: productAttributes.rows, variants: variants.rows, media: mediaItems } });
    } catch (error) {
      app.log.error({ err: error }, 'Failed to read product detail');
      return reply.code(503).send({ error: { code: 'CATALOGUE_UNAVAILABLE', message: 'Catalogue is temporarily unavailable' } });
    }
  });
};
