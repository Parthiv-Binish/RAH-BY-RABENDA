import type { FastifyPluginAsync } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { requirePermission } from '../access/guards.js';
import { createProductSchema, productListQuerySchema } from './schemas.js';

type Options = { database: Pool | null };
const globalScope = () => ({ type: 'GLOBAL' as const });

export const adminCatalogueRoutes: FastifyPluginAsync<Options> = async (app, { database }) => {
  app.get('/products', { preHandler: requirePermission(database, 'catalogue.product.read', globalScope) }, async (request, reply) => {
    if (!database) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Catalogue admin is unavailable' } });
    const parsed = productListQuerySchema.safeParse(request.query);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid product list filters' } });
    const { page, pageSize, status } = parsed.data;
    const result = await database.query(
      \`SELECT p.id, p.product_code AS "productCode", p.slug, p.name, p.status,
        p.source_strategy AS "sourceStrategy", p.created_at AS "createdAt",
        count(pv.id)::int AS "variantCount"
       FROM public.products p LEFT JOIN public.product_variants pv ON pv.product_id = p.id
       WHERE ($1::text IS NULL OR p.status = $1)
       GROUP BY p.id ORDER BY p.created_at DESC, p.id DESC
       LIMIT $2 OFFSET $3\`,
      [status ?? null, pageSize, (page - 1) * pageSize],
    );
    return reply.send({ data: result.rows, pagination: { page, pageSize } });
  });

  app.post('/products', { preHandler: requirePermission(database, 'catalogue.product.write', globalScope) }, async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Catalogue admin is unavailable' } });
    const parsed = createProductSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid product data', fields: parsed.error.flatten().fieldErrors } });
    const client = await database.connect();
    try {
      await client.query('BEGIN');
      const actor = await client.query<{ id: string }>(
        "SELECT id FROM public.app_users WHERE auth_issuer = $1 AND auth_subject = $2 AND user_type = 'STAFF' AND status = 'ACTIVE' FOR SHARE",
        [request.identity.issuer, request.identity.subject],
      );
      if (!actor.rows[0]) { await client.query('ROLLBACK'); return reply.code(403).send({ error: { code: 'ACTOR_NOT_PROVISIONED', message: 'Staff account is not provisioned' } }); }
      const category = await client.query("SELECT id FROM public.categories WHERE id = $1 AND active = true", [parsed.data.categoryId]);
      if (!category.rows[0]) { await client.query('ROLLBACK'); return reply.code(422).send({ error: { code: 'CATEGORY_UNAVAILABLE', message: 'Selected category is not active' } }); }
      if (parsed.data.brandId) {
        const brand = await client.query("SELECT id FROM public.brands WHERE id = $1 AND active = true", [parsed.data.brandId]);
        if (!brand.rows[0]) { await client.query('ROLLBACK'); return reply.code(422).send({ error: { code: 'BRAND_UNAVAILABLE', message: 'Selected brand is not active' } }); }
      }
      if (parsed.data.taxCategoryId) {
        const tax = await client.query("SELECT id FROM public.tax_categories WHERE id = $1 AND active = true", [parsed.data.taxCategoryId]);
        if (!tax.rows[0]) { await client.query('ROLLBACK'); return reply.code(422).send({ error: { code: 'TAX_CATEGORY_UNAVAILABLE', message: 'Selected tax category is not active' } }); }
      }
      const product = await client.query<{ id: string; product_code: string; slug: string; name: string; status: string }>(
        \`INSERT INTO public.products (product_code, slug, name, description, brand_id, tax_category_id, source_strategy, seo_title, seo_description)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         RETURNING id, product_code, slug, name, status\`,
        [parsed.data.productCode, parsed.data.slug, parsed.data.name, parsed.data.description ?? null, parsed.data.brandId ?? null,
          parsed.data.taxCategoryId ?? null, parsed.data.sourceStrategy, parsed.data.seoTitle ?? null, parsed.data.seoDescription ?? null],
      );
      const productRow = product.rows[0];
      if (!productRow) throw new Error('Product insert returned no row');
      await client.query('INSERT INTO public.product_category_map (product_id, category_id, is_primary) VALUES ($1,$2,true)', [productRow.id, parsed.data.categoryId]);
      const variants: Array<{ id: string; sku: string }> = [];
      for (const variant of parsed.data.variants) {
        const created = await client.query<{ id: string; sku: string }>(
          \`INSERT INTO public.product_variants (product_id, sku, barcode, variant_name, status)
           VALUES ($1,$2,$3,$4,'ACTIVE') RETURNING id, sku\`,
          [productRow.id, variant.sku, variant.barcode ?? null, variant.variantName ?? null],
        );
        const variantRow = created.rows[0];
        if (!variantRow) throw new Error('Variant insert returned no row');
        await client.query(
          'INSERT INTO public.product_prices (variant_id, amount_minor, compare_at_minor, created_by) VALUES ($1,$2,$3,$4)',
          [variantRow.id, variant.priceMinor, variant.compareAtMinor ?? null, actor.rows[0].id],
        );
        variants.push({ id: variantRow.id, sku: variantRow.sku });
      }
      await client.query(
        \`INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, after_json, reason, correlation_id)
         VALUES ($1,'PRODUCT_CREATED','PRODUCT',$2,$3::jsonb,'Product created in draft state',$4)\`,
        [actor.rows[0].id, productRow.id, JSON.stringify({ ...productRow, variants }), request.id],
      );
      await client.query('COMMIT');
      return reply.code(201).send({ data: { ...productRow, variants } });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      const code = (error as { code?: string }).code;
      if (code === '23505') return reply.code(409).send({ error: { code: 'PRODUCT_CONFLICT', message: 'Product code, slug, SKU or barcode already exists' } });
      request.log.error({ err: error }, 'Product creation failed');
      return reply.code(500).send({ error: { code: 'PRODUCT_CREATE_FAILED', message: 'Could not create product' } });
    } finally { client.release(); }
  });

  app.post<{ Params: { productId: string } }>('/products/:productId/publish', { preHandler: requirePermission(database, 'catalogue.product.publish', globalScope) }, async (request, reply) => {
    if (!database) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Catalogue admin is unavailable' } });
    const parsedId = z.string().uuid().safeParse(request.params.productId);
    if (!parsedId.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid product id' } });
    const completeness = await database.query<{ variant_count: number; priced_count: number; category_count: number }>(
      \`SELECT count(DISTINCT pv.id)::int AS variant_count,
        count(DISTINCT CASE WHEN pp.id IS NOT NULL THEN pv.id END)::int AS priced_count,
        (SELECT count(*)::int FROM public.product_category_map pcm WHERE pcm.product_id = p.id) AS category_count
       FROM public.products p LEFT JOIN public.product_variants pv ON pv.product_id = p.id AND pv.status = 'ACTIVE'
       LEFT JOIN public.product_prices pp ON pp.variant_id = pv.id AND pp.effective_from <= now() AND (pp.effective_to IS NULL OR pp.effective_to > now())
       WHERE p.id = $1 GROUP BY p.id\`,
      [parsedId.data],
    );
    const row = completeness.rows[0];
    if (!row) return reply.code(404).send({ error: { code: 'PRODUCT_NOT_FOUND', message: 'Product not found' } });
    if (row.variant_count < 1 || row.priced_count !== row.variant_count || row.category_count < 1) {
      return reply.code(422).send({ error: { code: 'PRODUCT_INCOMPLETE', message: 'Product needs an active priced variant and category before publishing' } });
    }
    const updated = await database.query(
      \`UPDATE public.products SET status = 'ACTIVE', published_at = COALESCE(published_at, now()), updated_at = now()
       WHERE id = $1 AND status IN ('DRAFT','IN_REVIEW') RETURNING id, product_code AS "productCode", slug, name, status, published_at AS "publishedAt"\`,
      [parsedId.data],
    );
    if (!updated.rows[0]) return reply.code(409).send({ error: { code: 'PRODUCT_STATE_CONFLICT', message: 'Product cannot be published from its current state' } });
    return reply.send({ data: updated.rows[0] });
  });
};
