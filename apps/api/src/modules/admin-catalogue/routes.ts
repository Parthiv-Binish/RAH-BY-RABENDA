import type { FastifyPluginAsync } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import { z } from 'zod';
import { requirePermission } from '../access/guards.js';
import { validateCatalogCsv } from './import-validation.js';
import { createProductSchema, productListQuerySchema, updateProductSchema, updatePriceSchema, attributeDefinitionSchema, attributeListQuerySchema, attributeAssignmentsSchema, updateVariantSchema, catalogueImportPreviewSchema, categoryCreateSchema, categoryUpdateSchema } from './schemas.js';

type Options = { database: Pool | null };
const globalScope = () => ({ type: 'GLOBAL' as const });


type AttributeAppliesTo = 'PRODUCT' | 'VARIANT';
type AttributeAssignment = { attributeId: string; value: string | number | boolean };

async function replaceAttributeAssignments(
  client: PoolClient,
  appliesTo: AttributeAppliesTo,
  ownerId: string,
  assignments: AttributeAssignment[],
): Promise<string | null> {
  const definitions = await client.query<{ id: string; data_type: string; required: boolean }>(
    `SELECT id, data_type, required FROM public.attribute_definitions
     WHERE active = true AND applies_to = $1 AND (id = ANY($2::uuid[]) OR required = true)`,
    [appliesTo, assignments.map((item) => item.attributeId)],
  );
  const byId = new Map(definitions.rows.map((item) => [item.id, item] as const));
  for (const item of assignments) {
    if (!byId.has(item.attributeId)) return 'Attribute is inactive, unknown or not applicable to this record';
  }
  for (const definition of definitions.rows) {
    if (definition.required && !assignments.some((item) => item.attributeId === definition.id)) {
      return 'A required attribute is missing';
    }
  }
  const prepared: Array<{ id: string; enumId: string | null; text: string | null; number: number | null; boolean: boolean | null; date: string | null }> = [];
  for (const item of assignments) {
    const definition = byId.get(item.attributeId);
    if (!definition) return 'Attribute is not available';
    const value = item.value;
    const row = { id: item.attributeId, enumId: null as string | null, text: null as string | null,
      number: null as number | null, boolean: null as boolean | null, date: null as string | null };
    if (definition.data_type === 'TEXT') {
      if (typeof value !== 'string') return 'Text attribute requires a string value';
      row.text = value;
    } else if (definition.data_type === 'NUMBER') {
      if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) >= 1e14) return 'Number attribute requires a valid numeric value';
      row.number = value;
    } else if (definition.data_type === 'BOOLEAN') {
      if (typeof value !== 'boolean') return 'Boolean attribute requires true or false';
      row.boolean = value;
    } else if (definition.data_type === 'DATE') {
      if (typeof value !== 'string' || !/^\\d{4}-\\d{2}-\\d{2}$/.test(value)) return 'Date attribute requires YYYY-MM-DD';
      const parsedDate = new Date(`${value}T00:00:00.000Z`);
      if (Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== value) return 'Date attribute value is invalid';
      row.date = value;
    } else if (definition.data_type === 'ENUM') {
      if (typeof value !== 'string' || !z.string().uuid().safeParse(value).success) return 'Enum attribute requires an option id';
      const option = await client.query(
        'SELECT id FROM public.attribute_values WHERE id = $1 AND attribute_id = $2 AND active = true',
        [value, item.attributeId],
      );
      if (!option.rows[0]) return 'Enum option is not active for this attribute';
      row.enumId = value;
    } else return 'Unsupported attribute type';
    prepared.push(row);
  }

  const table = appliesTo === 'PRODUCT' ? 'public.product_attribute_values' : 'public.variant_attribute_values';
  const ownerColumn = appliesTo === 'PRODUCT' ? 'product_id' : 'variant_id';
  await client.query(`DELETE FROM ${table} WHERE ${ownerColumn} = $1`, [ownerId]);
  for (const row of prepared) {
    await client.query(
      `INSERT INTO ${table} (${ownerColumn}, attribute_id, attribute_value_id, value_text, value_number, value_boolean, value_date)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [ownerId, row.id, row.enumId, row.text, row.number, row.boolean, row.date],
    );
  }
  return null;
}

async function findStaffActor(client: PoolClient, identity: { issuer: string; subject: string }): Promise<string | null> {
  const result = await client.query<{ id: string }>(
    "SELECT id FROM public.app_users WHERE auth_issuer = $1 AND auth_subject = $2 AND user_type = 'STAFF' AND status = 'ACTIVE' FOR SHARE",
    [identity.issuer, identity.subject],
  );
  return result.rows[0]?.id ?? null;
}

export const adminCatalogueRoutes: FastifyPluginAsync<Options> = async (app, { database }) => {


  app.post('/imports/preview',
    { preHandler: requirePermission(database, 'catalogue.import.commit', globalScope) },
    async (request, reply) => {
      if (!database || !request.identity) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Catalogue import is unavailable' } });
      const parsed = catalogueImportPreviewSchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid import preview payload' } });
      let products;
      try { products = validateCatalogCsv(parsed.data.csv); }
      catch (error) {
        return reply.code(400).send({ error: { code: 'CSV_INVALID', message: error instanceof Error ? error.message : 'CSV could not be parsed' } });
      }
      const validProducts = products.filter((item) => item.product !== null);
      if (validProducts.length > 0) {
        const categoryIds = [...new Set(validProducts.map((item) => item.product!.categoryId))];
        const brandIds = [...new Set(validProducts.map((item) => item.product!.brandId).filter((id): id is string => Boolean(id)))];
        const taxIds = [...new Set(validProducts.map((item) => item.product!.taxCategoryId).filter((id): id is string => Boolean(id)))];
        const codes = validProducts.map((item) => item.product!.productCode);
        const slugs = validProducts.map((item) => item.product!.slug);
        const skus = validProducts.flatMap((item) => item.product!.variants.map((variant) => variant.sku));
        const [categories, brands, taxes, productConflicts, variantConflicts] = await Promise.all([
          database.query<{ id: string }>('SELECT id FROM public.categories WHERE active = true AND id = ANY($1::uuid[])', [categoryIds]),
          database.query<{ id: string }>('SELECT id FROM public.brands WHERE active = true AND id = ANY($1::uuid[])', [brandIds]),
          database.query<{ id: string }>('SELECT id FROM public.tax_categories WHERE active = true AND id = ANY($1::uuid[])', [taxIds]),
          database.query<{ product_code: string; slug: string }>(
            'SELECT product_code, slug FROM public.products WHERE product_code = ANY($1::text[]) OR slug = ANY($2::text[])',
            [codes, slugs],
          ),
          database.query<{ sku: string }>('SELECT sku FROM public.product_variants WHERE sku = ANY($1::text[])', [skus]),
        ]);
        const categorySet = new Set(categories.rows.map((row) => row.id));
        const brandSet = new Set(brands.rows.map((row) => row.id));
        const taxSet = new Set(taxes.rows.map((row) => row.id));
        const productConflictSet = new Set(productConflicts.rows.flatMap((row) => [row.product_code, row.slug]));
        const variantConflictSet = new Set(variantConflicts.rows.map((row) => row.sku));
        for (const item of validProducts) {
          const product = item.product!;
          if (!categorySet.has(product.categoryId)) item.errors.push('Category is inactive or does not exist');
          if (product.brandId && !brandSet.has(product.brandId)) item.errors.push('Brand is inactive or does not exist');
          if (product.taxCategoryId && !taxSet.has(product.taxCategoryId)) item.errors.push('Tax category is inactive or does not exist');
          if (productConflictSet.has(product.productCode)) item.errors.push('Product code already exists');
          if (productConflictSet.has(product.slug)) item.errors.push('Product slug already exists');
          for (const variant of product.variants) if (variantConflictSet.has(variant.sku)) item.errors.push(`SKU ${variant.sku} already exists`);
          if (item.errors.length) item.product = null;
        }
      }
      const client = await database.connect();
      try {
        await client.query('BEGIN');
        const actorId = await findStaffActor(client, request.identity);
        if (!actorId) { await client.query('ROLLBACK'); return reply.code(403).send({ error: { code: 'ACTOR_NOT_PROVISIONED', message: 'Staff account is not provisioned' } }); }
        const validCount = products.filter((item) => item.product !== null).length;
        const invalidCount = products.length - validCount;
        const job = await client.query<{ id: string }>(
          `INSERT INTO public.catalogue_import_jobs (file_name, status, created_by, total_products, valid_products, invalid_products)
           VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
          [parsed.data.fileName, invalidCount ? 'HAS_ERRORS' : 'VALIDATED', actorId, products.length, validCount, invalidCount],
        );
        const jobId = job.rows[0]?.id;
        if (!jobId) throw new Error('Import job insert returned no id');
        for (const item of products) {
          await client.query(
            `INSERT INTO public.catalogue_import_rows (job_id, product_code, first_csv_row, payload, status, errors)
             VALUES ($1,$2,$3,$4::jsonb,$5,$6::jsonb)`,
            [jobId, item.productCode, item.firstCsvRow, JSON.stringify(item.payload),
              item.product ? 'VALID' : 'INVALID', JSON.stringify(item.errors)],
          );
        }
        await client.query(
          `INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, after_json, reason, correlation_id)
           VALUES ($1,'CATALOGUE_IMPORT_VALIDATED','CATALOGUE_IMPORT',$2,$3::jsonb,'CSV import validation completed',$4)`,
          [actorId, jobId, JSON.stringify({ totalProducts: products.length, validProducts: validCount, invalidProducts: invalidCount }), request.id],
        );
        await client.query('COMMIT');
        return reply.code(201).send({ data: { jobId, status: invalidCount ? 'HAS_ERRORS' : 'VALIDATED',
          totalProducts: products.length, validProducts: validCount, invalidProducts: invalidCount,
          products: products.map(({ productCode, firstCsvRow, errors }) => ({ productCode, firstCsvRow, errors })) } });
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        request.log.error({ err: error }, 'Catalogue import preview failed');
        return reply.code(500).send({ error: { code: 'IMPORT_PREVIEW_FAILED', message: 'Could not save import validation' } });
      } finally { client.release(); }
    });

  app.get('/imports',
    { preHandler: requirePermission(database, 'catalogue.import.read', globalScope) },
    async (_request, reply) => {
      if (!database) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Catalogue imports are unavailable' } });
      const result = await database.query(
        `SELECT j.id, j.file_name AS "fileName", j.status, j.total_products AS "totalProducts",
          j.valid_products AS "validProducts", j.invalid_products AS "invalidProducts",
          j.created_at AS "createdAt", j.committed_at AS "committedAt",
          sp.employee_code AS "creatorEmployeeCode"
         FROM public.catalogue_import_jobs j
         LEFT JOIN public.staff_profiles sp ON sp.user_id = j.created_by
         ORDER BY j.created_at DESC LIMIT 50`,
      );
      return reply.send({ data: result.rows });
    });

  app.get<{ Params: { jobId: string } }>('/imports/:jobId',
    { preHandler: requirePermission(database, 'catalogue.import.read', globalScope) },
    async (request, reply) => {
      if (!database) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Catalogue import is unavailable' } });
      const jobId = z.string().uuid().safeParse(request.params.jobId);
      if (!jobId.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid import id' } });
      const [job, rows] = await Promise.all([
        database.query('SELECT id, file_name AS "fileName", status, total_products AS "totalProducts", valid_products AS "validProducts", invalid_products AS "invalidProducts", created_at AS "createdAt", committed_at AS "committedAt" FROM public.catalogue_import_jobs WHERE id = $1', [jobId.data]),
        database.query('SELECT product_code AS "productCode", first_csv_row AS "firstCsvRow", status, errors, product_id AS "productId" FROM public.catalogue_import_rows WHERE job_id = $1 ORDER BY first_csv_row', [jobId.data]),
      ]);
      if (!job.rows[0]) return reply.code(404).send({ error: { code: 'IMPORT_NOT_FOUND', message: 'Import job not found' } });
      return reply.send({ data: { ...job.rows[0], rows: rows.rows } });
    });

  app.post<{ Params: { jobId: string } }>('/imports/:jobId/commit',
    { preHandler: requirePermission(database, 'catalogue.import.commit', globalScope) },
    async (request, reply) => {
      if (!database || !request.identity) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Catalogue import commit is unavailable' } });
      const jobId = z.string().uuid().safeParse(request.params.jobId);
      if (!jobId.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid import id' } });
      const client = await database.connect();
      try {
        await client.query('BEGIN');
        const actorId = await findStaffActor(client, request.identity);
        if (!actorId) { await client.query('ROLLBACK'); return reply.code(403).send({ error: { code: 'ACTOR_NOT_PROVISIONED', message: 'Staff account is not provisioned' } }); }
        const jobResult = await client.query<{ id: string; created_by: string; status: string }>(
          'SELECT id, created_by, status FROM public.catalogue_import_jobs WHERE id = $1 FOR UPDATE',
          [jobId.data],
        );
        const job = jobResult.rows[0];
        if (!job) { await client.query('ROLLBACK'); return reply.code(404).send({ error: { code: 'IMPORT_NOT_FOUND', message: 'Import job not found' } }); }
        if (job.status !== 'VALIDATED') {
          await client.query('ROLLBACK');
          return reply.code(409).send({ error: { code: 'IMPORT_NOT_READY', message: 'Import must be fully valid and not previously committed' } });
        }
        if (job.created_by === actorId) {
          await client.query('ROLLBACK');
          return reply.code(409).send({ error: { code: 'IMPORT_MAKER_CHECKER_REQUIRED', message: 'A different staff member must commit this import' } });
        }
        const rows = await client.query<{ id: string; payload: unknown }>(
          "SELECT id, payload FROM public.catalogue_import_rows WHERE job_id = $1 AND status = 'VALID' ORDER BY first_csv_row FOR UPDATE",
          [jobId.data],
        );
        for (const row of rows.rows) {
          const parsedProduct = createProductSchema.safeParse(row.payload);
          if (!parsedProduct.success) throw new Error('Stored import payload failed validation');
          const product = parsedProduct.data;
          const category = await client.query('SELECT id FROM public.categories WHERE id = $1 AND active = true FOR SHARE', [product.categoryId]);
          if (!category.rows[0]) {
            await client.query('ROLLBACK');
            return reply.code(409).send({ error: { code: 'IMPORT_REFERENCE_CHANGED', message: `Category for product ${product.productCode} is no longer active` } });
          }
          if (product.brandId) {
            const brand = await client.query('SELECT id FROM public.brands WHERE id = $1 AND active = true FOR SHARE', [product.brandId]);
            if (!brand.rows[0]) {
              await client.query('ROLLBACK');
              return reply.code(409).send({ error: { code: 'IMPORT_REFERENCE_CHANGED', message: `Brand for product ${product.productCode} is no longer active` } });
            }
          }
          if (product.taxCategoryId) {
            const tax = await client.query('SELECT id FROM public.tax_categories WHERE id = $1 AND active = true FOR SHARE', [product.taxCategoryId]);
            if (!tax.rows[0]) {
              await client.query('ROLLBACK');
              return reply.code(409).send({ error: { code: 'IMPORT_REFERENCE_CHANGED', message: `Tax category for product ${product.productCode} is no longer active` } });
            }
          }
          const productResult = await client.query<{ id: string; product_code: string; slug: string; name: string }>(
            `INSERT INTO public.products (product_code, slug, name, description, brand_id, tax_category_id,
              source_strategy, seo_title, seo_description, created_by)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
             RETURNING id, product_code, slug, name`,
            [product.productCode, product.slug, product.name, product.description ?? null, product.brandId ?? null,
              product.taxCategoryId ?? null, product.sourceStrategy, product.seoTitle ?? null, product.seoDescription ?? null, job.created_by],
          );
          const productRow = productResult.rows[0];
          if (!productRow) throw new Error('Imported product insert returned no row');
          await client.query('INSERT INTO public.product_category_map (product_id, category_id, is_primary) VALUES ($1,$2,true)', [productRow.id, product.categoryId]);
          const variants: Array<{ id: string; sku: string }> = [];
          for (const variant of product.variants) {
            const insertedVariant = await client.query<{ id: string; sku: string }>(
              `INSERT INTO public.product_variants (product_id, sku, barcode, variant_name, weight_g, status)
               VALUES ($1,$2,$3,$4,$5,'ACTIVE') RETURNING id, sku`,
              [productRow.id, variant.sku, variant.barcode ?? null, variant.variantName ?? null, variant.weightGrams ?? null],
            );
            const variantRow = insertedVariant.rows[0];
            if (!variantRow) throw new Error('Imported variant insert returned no row');
            await client.query(
              'INSERT INTO public.product_prices (variant_id, amount_minor, compare_at_minor, created_by) VALUES ($1,$2,$3,$4)',
              [variantRow.id, variant.priceMinor, variant.compareAtMinor ?? null, job.created_by],
            );
            variants.push(variantRow);
          }
          await client.query(
            `INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, after_json, reason, correlation_id)
             VALUES ($1,'PRODUCT_CREATED','PRODUCT',$2,$3::jsonb,$4,$5)`,
            [actorId, productRow.id, JSON.stringify({ ...productRow, variants, importJobId: jobId.data }),
              `Imported from catalogue job ${jobId.data}`, request.id],
          );
          await client.query(
            "UPDATE public.catalogue_import_rows SET status = 'IMPORTED', product_id = $2 WHERE id = $1",
            [row.id, productRow.id],
          );
        }
        await client.query(
          `UPDATE public.catalogue_import_jobs SET status = 'COMMITTED', committed_by = $2,
            committed_at = now() WHERE id = $1`,
          [jobId.data, actorId],
        );
        await client.query(
          `INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, after_json, reason, correlation_id)
           VALUES ($1,'CATALOGUE_IMPORT_COMMITTED','CATALOGUE_IMPORT',$2,$3::jsonb,'Second-person import commit',$4)`,
          [actorId, jobId.data, JSON.stringify({ importedProducts: rows.rows.length, makerId: job.created_by }), request.id],
        );
        await client.query('COMMIT');
        return reply.send({ data: { jobId: jobId.data, status: 'COMMITTED', importedProducts: rows.rows.length } });
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        const code = (error as { code?: string }).code;
        if (code === '23505') return reply.code(409).send({ error: { code: 'IMPORT_CONFLICT', message: 'A product code, slug, SKU or barcode now conflicts with existing catalogue data' } });
        request.log.error({ err: error }, 'Catalogue import commit failed');
        return reply.code(500).send({ error: { code: 'IMPORT_COMMIT_FAILED', message: 'Could not commit catalogue import' } });
      } finally { client.release(); }
    });

  app.get('/attributes',
    { preHandler: requirePermission(database, 'catalogue.product.read', globalScope) },
    async (request, reply) => {
      if (!database) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Attribute catalogue is unavailable' } });
      const parsed = attributeListQuerySchema.safeParse(request.query);
      if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid attribute filters' } });
      const result = await database.query(
        `SELECT d.id, d.code, d.label, d.data_type AS "dataType", d.applies_to AS "appliesTo",
          d.filterable, d.variant_defining AS "variantDefining", d.required,
          COALESCE((SELECT jsonb_agg(jsonb_build_object('id', av.id, 'code', av.code, 'label', av.label)
            ORDER BY av.sort_order, av.label) FROM public.attribute_values av
            WHERE av.attribute_id = d.id AND av.active = true), '[]'::jsonb) AS values
         FROM public.attribute_definitions d
         WHERE d.active = true AND ($1::text IS NULL OR d.applies_to = $1)
         ORDER BY d.sort_order, d.label`,
        [parsed.data.appliesTo ?? null],
      );
      return reply.send({ data: result.rows });
    });

  app.post('/attributes',
    { preHandler: requirePermission(database, 'catalogue.attribute.write', globalScope) },
    async (request, reply) => {
      if (!database || !request.identity) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Attribute authoring is unavailable' } });
      const parsed = attributeDefinitionSchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid attribute definition', fields: parsed.error.flatten().fieldErrors } });
      const client = await database.connect();
      try {
        await client.query('BEGIN');
        const actorId = await findStaffActor(client, request.identity);
        if (!actorId) { await client.query('ROLLBACK'); return reply.code(403).send({ error: { code: 'ACTOR_NOT_PROVISIONED', message: 'Staff account is not provisioned' } }); }
        const created = await client.query<{ id: string }>(
          `INSERT INTO public.attribute_definitions (code, label, data_type, applies_to, filterable, variant_defining, required)
           VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
          [parsed.data.code, parsed.data.label, parsed.data.dataType, parsed.data.appliesTo,
            parsed.data.filterable, parsed.data.variantDefining, parsed.data.required],
        );
        const attributeId = created.rows[0]?.id;
        if (!attributeId) throw new Error('Attribute insert returned no id');
        const values: Array<{ id: string; code: string; label: string }> = [];
        for (const value of parsed.data.values) {
          const inserted = await client.query<{ id: string; code: string; label: string }>(
            'INSERT INTO public.attribute_values (attribute_id, code, label) VALUES ($1,$2,$3) RETURNING id, code, label',
            [attributeId, value.code, value.label],
          );
          if (inserted.rows[0]) values.push(inserted.rows[0]);
        }
        await client.query(
          `INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, after_json, reason, correlation_id)
           VALUES ($1,'ATTRIBUTE_CREATED','ATTRIBUTE',$2,$3::jsonb,'Catalogue attribute created',$4)`,
          [actorId, attributeId, JSON.stringify({ ...parsed.data, values }), request.id],
        );
        await client.query('COMMIT');
        return reply.code(201).send({ data: { id: attributeId, ...parsed.data, values } });
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        const code = (error as { code?: string }).code;
        if (code === '23505') return reply.code(409).send({ error: { code: 'ATTRIBUTE_CONFLICT', message: 'Attribute code or enum option already exists' } });
        request.log.error({ err: error }, 'Attribute creation failed');
        return reply.code(500).send({ error: { code: 'ATTRIBUTE_CREATE_FAILED', message: 'Could not create attribute' } });
      } finally { client.release(); }
    });

  app.get<{ Params: { productId: string } }>('/products/:productId/variants',
    { preHandler: requirePermission(database, 'catalogue.product.read', globalScope) },
    async (request, reply) => {
      if (!database) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Variant list is unavailable' } });
      const productId = z.string().uuid().safeParse(request.params.productId);
      if (!productId.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid product id' } });
      const product = await database.query('SELECT id FROM public.products WHERE id = $1', [productId.data]);
      if (!product.rows[0]) return reply.code(404).send({ error: { code: 'PRODUCT_NOT_FOUND', message: 'Product not found' } });
      const result = await database.query(
        `SELECT pv.id, pv.sku, pv.barcode, pv.variant_name AS "variantName", pv.weight_g AS "weightGrams",
          pv.dimensions_json AS dimensions, pv.status, pv.created_at AS "createdAt",
          (SELECT jsonb_build_object('priceMinor', pp.amount_minor::text, 'compareAtMinor', pp.compare_at_minor::text)
           FROM public.product_prices pp WHERE pp.variant_id = pv.id AND pp.approved_at IS NOT NULL
             AND pp.effective_from <= now() AND (pp.effective_to IS NULL OR pp.effective_to > now())
           ORDER BY pp.effective_from DESC LIMIT 1) AS "currentPrice",
          COALESCE((SELECT jsonb_agg(jsonb_build_object('attributeId', d.id, 'code', d.code, 'label', d.label,
            'value', COALESCE(vav.value_text, vav.value_number::text, vav.value_boolean::text,
              vav.value_date::text, av.id::text)) ORDER BY d.sort_order, d.label)
            FROM public.variant_attribute_values vav JOIN public.attribute_definitions d ON d.id = vav.attribute_id
            LEFT JOIN public.attribute_values av ON av.id = vav.attribute_value_id
            WHERE vav.variant_id = pv.id), '[]'::jsonb) AS attributes
         FROM public.product_variants pv WHERE pv.product_id = $1 ORDER BY pv.created_at, pv.sku`,
        [productId.data],
      );
      return reply.send({ data: result.rows });
    });

  app.patch<{ Params: { productId: string; variantId: string } }>(
    '/products/:productId/variants/:variantId',
    { preHandler: requirePermission(database, 'catalogue.product.write', globalScope) },
    async (request, reply) => {
      if (!database || !request.identity) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Variant authoring is unavailable' } });
      const productId = z.string().uuid().safeParse(request.params.productId);
      const variantId = z.string().uuid().safeParse(request.params.variantId);
      const parsed = updateVariantSchema.safeParse(request.body);
      if (!productId.success || !variantId.success || !parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid variant update' } });
      const client = await database.connect();
      try {
        await client.query('BEGIN');
        const actorId = await findStaffActor(client, request.identity);
        if (!actorId) { await client.query('ROLLBACK'); return reply.code(403).send({ error: { code: 'ACTOR_NOT_PROVISIONED', message: 'Staff account is not provisioned' } }); }
        const product = await client.query<{ id: string; status: string }>(
          'SELECT id, status FROM public.products WHERE id = $1 FOR UPDATE', [productId.data],
        );
        if (!product.rows[0]) { await client.query('ROLLBACK'); return reply.code(404).send({ error: { code: 'PRODUCT_NOT_FOUND', message: 'Product not found' } }); }
        if (product.rows[0].status === 'ARCHIVED') { await client.query('ROLLBACK'); return reply.code(409).send({ error: { code: 'PRODUCT_ARCHIVED', message: 'Archived products cannot be edited' } }); }
        const updated = await client.query(
          `UPDATE public.product_variants SET
            barcode = CASE WHEN $3 THEN $4 ELSE barcode END,
            variant_name = CASE WHEN $5 THEN $6 ELSE variant_name END,
            weight_g = CASE WHEN $7 THEN $8 ELSE weight_g END,
            dimensions_json = CASE WHEN $9 THEN COALESCE($10::jsonb, '{}'::jsonb) ELSE dimensions_json END,
            updated_at = now()
           WHERE id = $1 AND product_id = $2
           RETURNING id, sku, barcode, variant_name AS "variantName", weight_g AS "weightGrams",
             dimensions_json AS dimensions, status`,
          [variantId.data, productId.data,
            Object.hasOwn(parsed.data, 'barcode'), parsed.data.barcode ?? null,
            Object.hasOwn(parsed.data, 'variantName'), parsed.data.variantName ?? null,
            Object.hasOwn(parsed.data, 'weightGrams'), parsed.data.weightGrams ?? null,
            Object.hasOwn(parsed.data, 'dimensions'), parsed.data.dimensions === undefined ? null : JSON.stringify(parsed.data.dimensions)],
        );
        if (!updated.rows[0]) { await client.query('ROLLBACK'); return reply.code(404).send({ error: { code: 'VARIANT_NOT_FOUND', message: 'Variant not found' } }); }
        await client.query(
          `UPDATE public.products SET updated_by = $2,
            status = CASE WHEN status = 'ACTIVE' THEN 'IN_REVIEW' ELSE status END,
            approved_by = NULL, approved_at = NULL, updated_at = now()
           WHERE id = $1`,
          [productId.data, actorId],
        );
        await client.query(
          `INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, after_json, reason, correlation_id)
           VALUES ($1,'PRODUCT_VARIANT_UPDATED','PRODUCT_VARIANT',$2,$3::jsonb,'Variant metadata updated',$4)`,
          [actorId, variantId.data, JSON.stringify(updated.rows[0]), request.id],
        );
        await client.query('COMMIT');
        return reply.send({ data: updated.rows[0] });
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        const code = (error as { code?: string }).code;
        if (code === '23505') return reply.code(409).send({ error: { code: 'VARIANT_CONFLICT', message: 'Barcode already exists' } });
        request.log.error({ err: error }, 'Variant update failed');
        return reply.code(500).send({ error: { code: 'VARIANT_UPDATE_FAILED', message: 'Could not update variant' } });
      } finally { client.release(); }
    });

  app.put<{ Params: { productId: string } }>('/products/:productId/attributes',
    { preHandler: requirePermission(database, 'catalogue.product.write', globalScope) },
    async (request, reply) => {
      if (!database || !request.identity) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Product attribute authoring is unavailable' } });
      const productId = z.string().uuid().safeParse(request.params.productId);
      const parsed = attributeAssignmentsSchema.safeParse(request.body);
      if (!productId.success || !parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid product attribute assignments' } });
      const client = await database.connect();
      try {
        await client.query('BEGIN');
        const actorId = await findStaffActor(client, request.identity);
        if (!actorId) { await client.query('ROLLBACK'); return reply.code(403).send({ error: { code: 'ACTOR_NOT_PROVISIONED', message: 'Staff account is not provisioned' } }); }
        const product = await client.query<{ id: string; status: string }>('SELECT id, status FROM public.products WHERE id = $1 FOR UPDATE', [productId.data]);
        if (!product.rows[0]) { await client.query('ROLLBACK'); return reply.code(404).send({ error: { code: 'PRODUCT_NOT_FOUND', message: 'Product not found' } }); }
        if (product.rows[0].status === 'ARCHIVED') { await client.query('ROLLBACK'); return reply.code(409).send({ error: { code: 'PRODUCT_ARCHIVED', message: 'Archived products cannot be edited' } }); }
        const error = await replaceAttributeAssignments(client, 'PRODUCT', productId.data, parsed.data);
        if (error) { await client.query('ROLLBACK'); return reply.code(422).send({ error: { code: 'ATTRIBUTE_ASSIGNMENT_INVALID', message: error } }); }
        await client.query(
          `UPDATE public.products SET updated_by = $2,
            status = CASE WHEN status = 'ACTIVE' THEN 'IN_REVIEW' ELSE status END,
            approved_by = NULL, approved_at = NULL, updated_at = now() WHERE id = $1`,
          [productId.data, actorId],
        );
        await client.query(
          `INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, after_json, reason, correlation_id)
           VALUES ($1,'PRODUCT_ATTRIBUTES_REPLACED','PRODUCT',$2,$3::jsonb,'Product attributes replaced',$4)`,
          [actorId, productId.data, JSON.stringify({ attributeCount: parsed.data.length }), request.id],
        );
        await client.query('COMMIT');
        return reply.send({ data: { productId: productId.data, attributeCount: parsed.data.length } });
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        request.log.error({ err: error }, 'Product attribute replacement failed');
        return reply.code(500).send({ error: { code: 'PRODUCT_ATTRIBUTES_FAILED', message: 'Could not update product attributes' } });
      } finally { client.release(); }
    });

  app.put<{ Params: { productId: string; variantId: string } }>(
    '/products/:productId/variants/:variantId/attributes',
    { preHandler: requirePermission(database, 'catalogue.product.write', globalScope) },
    async (request, reply) => {
      if (!database || !request.identity) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Variant attribute authoring is unavailable' } });
      const productId = z.string().uuid().safeParse(request.params.productId);
      const variantId = z.string().uuid().safeParse(request.params.variantId);
      const parsed = attributeAssignmentsSchema.safeParse(request.body);
      if (!productId.success || !variantId.success || !parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid variant attribute assignments' } });
      const client = await database.connect();
      try {
        await client.query('BEGIN');
        const actorId = await findStaffActor(client, request.identity);
        if (!actorId) { await client.query('ROLLBACK'); return reply.code(403).send({ error: { code: 'ACTOR_NOT_PROVISIONED', message: 'Staff account is not provisioned' } }); }
        const product = await client.query<{ id: string; status: string }>('SELECT id, status FROM public.products WHERE id = $1 FOR UPDATE', [productId.data]);
        if (!product.rows[0]) { await client.query('ROLLBACK'); return reply.code(404).send({ error: { code: 'PRODUCT_NOT_FOUND', message: 'Product not found' } }); }
        if (product.rows[0].status === 'ARCHIVED') { await client.query('ROLLBACK'); return reply.code(409).send({ error: { code: 'PRODUCT_ARCHIVED', message: 'Archived products cannot be edited' } }); }
        const variant = await client.query('SELECT id FROM public.product_variants WHERE id = $1 AND product_id = $2 FOR UPDATE', [variantId.data, productId.data]);
        if (!variant.rows[0]) { await client.query('ROLLBACK'); return reply.code(404).send({ error: { code: 'VARIANT_NOT_FOUND', message: 'Variant not found' } }); }
        const error = await replaceAttributeAssignments(client, 'VARIANT', variantId.data, parsed.data);
        if (error) { await client.query('ROLLBACK'); return reply.code(422).send({ error: { code: 'ATTRIBUTE_ASSIGNMENT_INVALID', message: error } }); }
        await client.query(
          `UPDATE public.products SET updated_by = $2,
            status = CASE WHEN status = 'ACTIVE' THEN 'IN_REVIEW' ELSE status END,
            approved_by = NULL, approved_at = NULL, updated_at = now() WHERE id = $1`,
          [productId.data, actorId],
        );
        await client.query(
          `INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, after_json, reason, correlation_id)
           VALUES ($1,'VARIANT_ATTRIBUTES_REPLACED','PRODUCT_VARIANT',$2,$3::jsonb,'Variant attributes replaced',$4)`,
          [actorId, variantId.data, JSON.stringify({ attributeCount: parsed.data.length }), request.id],
        );
        await client.query('COMMIT');
        return reply.send({ data: { productId: productId.data, variantId: variantId.data, attributeCount: parsed.data.length } });
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        request.log.error({ err: error }, 'Variant attribute replacement failed');
        return reply.code(500).send({ error: { code: 'VARIANT_ATTRIBUTES_FAILED', message: 'Could not update variant attributes' } });
      } finally { client.release(); }
    });

  app.get('/categories', { preHandler: requirePermission(database, 'catalogue.product.read', globalScope) }, async (_request, reply) => {
    if (!database) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Category master data is unavailable' } });
    const result = await database.query(
      `SELECT c.id, c.code, c.name, c.slug, c.parent_id AS "parentId", p.name AS "parentName",
        c.department_id AS "departmentId", d.name AS "departmentName", c.description,
        c.sort_order AS "sortOrder", c.active, c.updated_at AS "updatedAt"
       FROM public.categories c
       LEFT JOIN public.categories p ON p.id = c.parent_id
       LEFT JOIN public.departments d ON d.id = c.department_id
       WHERE c.active = true ORDER BY c.sort_order, c.name`,
    );
    return reply.send({ data: result.rows });
  });

  app.get('/reference-data', { preHandler: requirePermission(database, 'catalogue.product.read', globalScope) }, async (_request, reply) => {
    if (!database) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Catalogue reference data is unavailable' } });
    const [brands, taxCategories, departments] = await Promise.all([
      database.query('SELECT id, name, slug FROM public.brands WHERE active = true ORDER BY name'),
      database.query('SELECT id, code, label, hsn_sac AS "hsnSac", gst_rate AS "gstRate" FROM public.tax_categories WHERE active = true ORDER BY code'),
      database.query('SELECT id, code, name FROM public.departments WHERE active = true ORDER BY sort_order, name'),
    ]);
    return reply.send({ data: { brands: brands.rows, taxCategories: taxCategories.rows, departments: departments.rows } });
  });

  app.post('/categories', { preHandler: requirePermission(database, 'master_data.category.write', globalScope) }, async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Category authoring is unavailable' } });
    const parsed = categoryCreateSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid category data', fields: parsed.error.flatten().fieldErrors } });
    const client = await database.connect();
    try {
      await client.query('BEGIN');
      const actorId = await findStaffActor(client, request.identity);
      if (!actorId) { await client.query('ROLLBACK'); return reply.code(403).send({ error: { code: 'ACTOR_NOT_PROVISIONED', message: 'Staff account is not provisioned' } }); }
      if (parsed.data.parentId) {
        const parent = await client.query('SELECT id FROM public.categories WHERE id = $1 AND active = true FOR SHARE', [parsed.data.parentId]);
        if (!parent.rows[0]) { await client.query('ROLLBACK'); return reply.code(422).send({ error: { code: 'CATEGORY_PARENT_UNAVAILABLE', message: 'Parent category is not active' } }); }
      }
      if (parsed.data.departmentId) {
        const department = await client.query('SELECT id FROM public.departments WHERE id = $1 AND active = true FOR SHARE', [parsed.data.departmentId]);
        if (!department.rows[0]) { await client.query('ROLLBACK'); return reply.code(422).send({ error: { code: 'DEPARTMENT_UNAVAILABLE', message: 'Department is not active' } }); }
      }
      const created = await client.query(
        `INSERT INTO public.categories (code, name, slug, parent_id, department_id, description, sort_order)
         VALUES ($1,$2,$3,$4,$5,$6,$7)
         RETURNING id, code, name, slug, parent_id AS "parentId", department_id AS "departmentId",
           description, sort_order AS "sortOrder", active`,
        [parsed.data.code, parsed.data.name, parsed.data.slug, parsed.data.parentId ?? null,
          parsed.data.departmentId ?? null, parsed.data.description ?? null, parsed.data.sortOrder],
      );
      const category = created.rows[0];
      await client.query(
        `INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, after_json, reason, correlation_id)
         VALUES ($1,'CATEGORY_CREATED','CATEGORY',$2,$3::jsonb,'Catalogue category created',$4)`,
        [actorId, category.id, JSON.stringify(category), request.id],
      );
      await client.query('COMMIT');
      return reply.code(201).send({ data: category });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      if ((error as { code?: string }).code === '23505') return reply.code(409).send({ error: { code: 'CATEGORY_CONFLICT', message: 'Category code or slug already exists' } });
      request.log.error({ err: error }, 'Category creation failed');
      return reply.code(500).send({ error: { code: 'CATEGORY_CREATE_FAILED', message: 'Could not create category' } });
    } finally { client.release(); }
  });

  app.patch<{ Params: { categoryId: string } }>('/categories/:categoryId', { preHandler: requirePermission(database, 'master_data.category.write', globalScope) }, async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Category authoring is unavailable' } });
    const categoryId = z.string().uuid().safeParse(request.params.categoryId);
    const parsed = categoryUpdateSchema.safeParse(request.body);
    if (!categoryId.success || !parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid category update' } });
    const client = await database.connect();
    try {
      await client.query('BEGIN');
      const actorId = await findStaffActor(client, request.identity);
      if (!actorId) { await client.query('ROLLBACK'); return reply.code(403).send({ error: { code: 'ACTOR_NOT_PROVISIONED', message: 'Staff account is not provisioned' } }); }
      const existing = await client.query('SELECT id, parent_id AS "parentId", active FROM public.categories WHERE id = $1 FOR UPDATE', [categoryId.data]);
      if (!existing.rows[0]) { await client.query('ROLLBACK'); return reply.code(404).send({ error: { code: 'CATEGORY_NOT_FOUND', message: 'Category not found' } }); }
      if (parsed.data.parentId === categoryId.data) { await client.query('ROLLBACK'); return reply.code(422).send({ error: { code: 'CATEGORY_CYCLE', message: 'A category cannot be its own parent' } }); }
      if (parsed.data.parentId) {
        const parent = await client.query(
          `WITH RECURSIVE descendants AS (
             SELECT id FROM public.categories WHERE id = $1
             UNION ALL SELECT c.id FROM public.categories c JOIN descendants d ON c.parent_id = d.id
           ) SELECT 1 FROM public.categories p WHERE p.id = $2 AND p.active = true
             AND NOT EXISTS (SELECT 1 FROM descendants WHERE id = p.id)`,
          [categoryId.data, parsed.data.parentId],
        );
        if (!parent.rows[0]) { await client.query('ROLLBACK'); return reply.code(422).send({ error: { code: 'CATEGORY_PARENT_INVALID', message: 'Parent must be active and cannot be a descendant' } }); }
      }
      if (parsed.data.departmentId) {
        const department = await client.query('SELECT id FROM public.departments WHERE id = $1 AND active = true', [parsed.data.departmentId]);
        if (!department.rows[0]) { await client.query('ROLLBACK'); return reply.code(422).send({ error: { code: 'DEPARTMENT_UNAVAILABLE', message: 'Department is not active' } }); }
      }
      if (parsed.data.active === false) {
        const [children, products] = await Promise.all([
          client.query('SELECT 1 FROM public.categories WHERE parent_id = $1 AND active = true LIMIT 1', [categoryId.data]),
          client.query('SELECT 1 FROM public.product_category_map WHERE category_id = $1 LIMIT 1', [categoryId.data]),
        ]);
        if (children.rows[0] || products.rows[0]) { await client.query('ROLLBACK'); return reply.code(409).send({ error: { code: 'CATEGORY_IN_USE', message: 'Reassign child categories and products before archiving this category' } }); }
      }
      const updated = await client.query(
        `UPDATE public.categories SET
          code = COALESCE($2,code), name = COALESCE($3,name), slug = COALESCE($4,slug),
          parent_id = CASE WHEN $5 THEN $6::uuid ELSE parent_id END,
          department_id = CASE WHEN $7 THEN $8::uuid ELSE department_id END,
          description = CASE WHEN $9 THEN $10 ELSE description END,
          sort_order = COALESCE($11,sort_order), active = COALESCE($12,active), updated_at = now()
         WHERE id = $1
         RETURNING id, code, name, slug, parent_id AS "parentId", department_id AS "departmentId",
           description, sort_order AS "sortOrder", active`,
        [categoryId.data, parsed.data.code ?? null, parsed.data.name ?? null, parsed.data.slug ?? null,
          Object.hasOwn(parsed.data,'parentId'), parsed.data.parentId ?? null,
          Object.hasOwn(parsed.data,'departmentId'), parsed.data.departmentId ?? null,
          Object.hasOwn(parsed.data,'description'), parsed.data.description ?? null,
          parsed.data.sortOrder ?? null, parsed.data.active ?? null],
      );
      await client.query(
        `INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, before_json, after_json, reason, correlation_id)
         VALUES ($1,'CATEGORY_UPDATED','CATEGORY',$2,$3::jsonb,$4::jsonb,'Catalogue category updated',$5)`,
        [actorId, categoryId.data, JSON.stringify(existing.rows[0]), JSON.stringify(updated.rows[0]), request.id],
      );
      await client.query('COMMIT');
      return reply.send({ data: updated.rows[0] });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      if ((error as { code?: string }).code === '23505') return reply.code(409).send({ error: { code: 'CATEGORY_CONFLICT', message: 'Category code or slug already exists' } });
      request.log.error({ err: error }, 'Category update failed');
      return reply.code(500).send({ error: { code: 'CATEGORY_UPDATE_FAILED', message: 'Could not update category' } });
    } finally { client.release(); }
  });

  app.get('/products', { preHandler: requirePermission(database, 'catalogue.product.read', globalScope) }, async (request, reply) => {
    if (!database) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Catalogue admin is unavailable' } });
    const parsed = productListQuerySchema.safeParse(request.query);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid product list filters' } });
    const { page, pageSize, status } = parsed.data;
    const result = await database.query(
      `SELECT p.id, p.product_code AS "productCode", p.slug, p.name, p.status,
        p.source_strategy AS "sourceStrategy", p.created_at AS "createdAt",
        count(pv.id)::int AS "variantCount"
       FROM public.products p LEFT JOIN public.product_variants pv ON pv.product_id = p.id
       WHERE ($1::text IS NULL OR p.status = $1)
       GROUP BY p.id ORDER BY p.created_at DESC, p.id DESC
       LIMIT $2 OFFSET $3`,
      [status ?? null, pageSize, (page - 1) * pageSize],
    );
    return reply.send({ data: result.rows, pagination: { page, pageSize } });
  });

  app.get<{ Params: { productId: string } }>('/products/:productId',
    { preHandler: requirePermission(database, 'catalogue.product.read', globalScope) },
    async (request, reply) => {
      if (!database) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Catalogue admin is unavailable' } });
      const productId = z.string().uuid().safeParse(request.params.productId);
      if (!productId.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid product id' } });
      const result = await database.query(
        `SELECT p.id, p.product_code AS "productCode", p.slug, p.name, p.description, p.status,
          p.brand_id AS "brandId", b.name AS "brandName", p.tax_category_id AS "taxCategoryId",
          tc.code AS "taxCategoryCode", p.source_strategy AS "sourceStrategy",
          p.seo_title AS "seoTitle", p.seo_description AS "seoDescription",
          (SELECT pcm.category_id FROM public.product_category_map pcm
           WHERE pcm.product_id = p.id AND pcm.is_primary = true LIMIT 1) AS "categoryId",
          (SELECT c.name FROM public.product_category_map pcm JOIN public.categories c ON c.id = pcm.category_id
           WHERE pcm.product_id = p.id AND pcm.is_primary = true LIMIT 1) AS "categoryName",
          COALESCE((SELECT jsonb_agg(jsonb_build_object('attributeId', d.id, 'value',
            COALESCE(pav.value_text, pav.value_number::text, pav.value_boolean::text, pav.value_date::text, av.id::text))
            ORDER BY d.sort_order, d.label)
            FROM public.product_attribute_values pav
            JOIN public.attribute_definitions d ON d.id = pav.attribute_id
            LEFT JOIN public.attribute_values av ON av.id = pav.attribute_value_id
            WHERE pav.product_id = p.id), '[]'::jsonb) AS attributes
         FROM public.products p
         LEFT JOIN public.brands b ON b.id = p.brand_id
         LEFT JOIN public.tax_categories tc ON tc.id = p.tax_category_id
         WHERE p.id = $1`,
        [productId.data],
      );
      if (!result.rows[0]) return reply.code(404).send({ error: { code: 'PRODUCT_NOT_FOUND', message: 'Product not found' } });
      return reply.send({ data: result.rows[0] });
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
        `INSERT INTO public.products (product_code, slug, name, description, brand_id, tax_category_id, source_strategy, seo_title, seo_description, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         RETURNING id, product_code, slug, name, status`,
        [parsed.data.productCode, parsed.data.slug, parsed.data.name, parsed.data.description ?? null, parsed.data.brandId ?? null,
          parsed.data.taxCategoryId ?? null, parsed.data.sourceStrategy, parsed.data.seoTitle ?? null, parsed.data.seoDescription ?? null, actor.rows[0].id],
      );
      const productRow = product.rows[0];
      if (!productRow) throw new Error('Product insert returned no row');
      await client.query('INSERT INTO public.product_category_map (product_id, category_id, is_primary) VALUES ($1,$2,true)', [productRow.id, parsed.data.categoryId]);
      const variants: Array<{ id: string; sku: string }> = [];
      for (const variant of parsed.data.variants) {
        const created = await client.query<{ id: string; sku: string }>(
          `INSERT INTO public.product_variants (product_id, sku, barcode, variant_name, weight_g, status)
           VALUES ($1,$2,$3,$4,$5,'ACTIVE') RETURNING id, sku`,
          [productRow.id, variant.sku, variant.barcode ?? null, variant.variantName ?? null, variant.weightGrams ?? null],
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
        `INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, after_json, reason, correlation_id)
         VALUES ($1,'PRODUCT_CREATED','PRODUCT',$2,$3::jsonb,'Product created in draft state',$4)`,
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

  app.patch<{ Params: { productId: string } }>('/products/:productId',
    { preHandler: requirePermission(database, 'catalogue.product.write', globalScope) },
    async (request, reply) => {
      if (!database || !request.identity) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Catalogue admin is unavailable' } });
      const productId = z.string().uuid().safeParse(request.params.productId);
      const parsed = updateProductSchema.safeParse(request.body);
      if (!productId.success || !parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid product update' } });
      const client = await database.connect();
      try {
        await client.query('BEGIN');
        const actor = await client.query<{ id: string }>(
          "SELECT id FROM public.app_users WHERE auth_issuer = $1 AND auth_subject = $2 AND user_type = 'STAFF' AND status = 'ACTIVE' FOR SHARE",
          [request.identity.issuer, request.identity.subject],
        );
        if (!actor.rows[0]) { await client.query('ROLLBACK'); return reply.code(403).send({ error: { code: 'ACTOR_NOT_PROVISIONED', message: 'Staff account is not provisioned' } }); }
        const existing = await client.query<{ id: string; status: string }>(
          'SELECT id, status FROM public.products WHERE id = $1 FOR UPDATE', [productId.data],
        );
        if (!existing.rows[0]) { await client.query('ROLLBACK'); return reply.code(404).send({ error: { code: 'PRODUCT_NOT_FOUND', message: 'Product not found' } }); }
        if (existing.rows[0].status === 'ARCHIVED') { await client.query('ROLLBACK'); return reply.code(409).send({ error: { code: 'PRODUCT_ARCHIVED', message: 'Archived products cannot be edited' } }); }
        if (parsed.data.categoryId) {
          const category = await client.query('SELECT id FROM public.categories WHERE id = $1 AND active = true', [parsed.data.categoryId]);
          if (!category.rows[0]) { await client.query('ROLLBACK'); return reply.code(422).send({ error: { code: 'CATEGORY_UNAVAILABLE', message: 'Selected category is not active' } }); }
        }
        if (Object.hasOwn(parsed.data, 'brandId') && parsed.data.brandId) {
          const brand = await client.query('SELECT id FROM public.brands WHERE id = $1 AND active = true', [parsed.data.brandId]);
          if (!brand.rows[0]) { await client.query('ROLLBACK'); return reply.code(422).send({ error: { code: 'BRAND_UNAVAILABLE', message: 'Selected brand is not active' } }); }
        }
        if (Object.hasOwn(parsed.data, 'taxCategoryId') && parsed.data.taxCategoryId) {
          const tax = await client.query('SELECT id FROM public.tax_categories WHERE id = $1 AND active = true', [parsed.data.taxCategoryId]);
          if (!tax.rows[0]) { await client.query('ROLLBACK'); return reply.code(422).send({ error: { code: 'TAX_CATEGORY_UNAVAILABLE', message: 'Selected tax category is not active' } }); }
        }
        const updated = await client.query(
          `UPDATE public.products SET
            name = COALESCE($2,name), description = CASE WHEN $3 THEN $4 ELSE description END,
            updated_by = $14, status = CASE WHEN status = 'ACTIVE' THEN 'IN_REVIEW' ELSE status END,
            approved_by = NULL, approved_at = NULL,
            brand_id = CASE WHEN $5 THEN $6::uuid ELSE brand_id END,
            tax_category_id = CASE WHEN $7 THEN $8::uuid ELSE tax_category_id END,
            source_strategy = COALESCE($9,source_strategy),
            seo_title = CASE WHEN $10 THEN $11 ELSE seo_title END,
            seo_description = CASE WHEN $12 THEN $13 ELSE seo_description END,
            updated_at = now()
           WHERE id = $1
           RETURNING id, product_code AS "productCode", slug, name, description, brand_id AS "brandId",
             tax_category_id AS "taxCategoryId", source_strategy AS "sourceStrategy", status`,
          [productId.data, parsed.data.name ?? null,
            Object.hasOwn(parsed.data, 'description'), parsed.data.description ?? null,
            Object.hasOwn(parsed.data, 'brandId'), parsed.data.brandId ?? null,
            Object.hasOwn(parsed.data, 'taxCategoryId'), parsed.data.taxCategoryId ?? null,
            parsed.data.sourceStrategy, Object.hasOwn(parsed.data, 'seoTitle'), parsed.data.seoTitle ?? null,
            Object.hasOwn(parsed.data, 'seoDescription'), parsed.data.seoDescription ?? null, actor.rows[0].id],
        );
        if (parsed.data.categoryId) {
          await client.query('UPDATE public.product_category_map SET is_primary = false WHERE product_id = $1', [productId.data]);
          await client.query(
            `INSERT INTO public.product_category_map (product_id, category_id, is_primary)
             VALUES ($1,$2,true) ON CONFLICT (product_id, category_id) DO UPDATE SET is_primary = true`,
            [productId.data, parsed.data.categoryId],
          );
        }
        await client.query(
          `INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, after_json, reason, correlation_id)
           VALUES ($1,'PRODUCT_UPDATED','PRODUCT',$2,$3::jsonb,'Product master updated',$4)`,
          [actor.rows[0].id, productId.data, JSON.stringify({ changedFields: Object.keys(parsed.data) }), request.id],
        );
        await client.query('COMMIT');
        return reply.send({ data: updated.rows[0] });
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        request.log.error({ err: error }, 'Product update failed');
        return reply.code(500).send({ error: { code: 'PRODUCT_UPDATE_FAILED', message: 'Could not update product' } });
      } finally { client.release(); }
    });

  app.post<{ Params: { productId: string } }>('/products/:productId/archive',
    { preHandler: requirePermission(database, 'catalogue.product.write', globalScope) },
    async (request, reply) => {
      if (!database || !request.identity) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Catalogue admin is unavailable' } });
      const productId = z.string().uuid().safeParse(request.params.productId);
      if (!productId.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid product id' } });
      const actor = await database.query<{ id: string }>(
        "SELECT id FROM public.app_users WHERE auth_issuer = $1 AND auth_subject = $2 AND user_type = 'STAFF' AND status = 'ACTIVE'",
        [request.identity.issuer, request.identity.subject],
      );
      if (!actor.rows[0]) return reply.code(403).send({ error: { code: 'ACTOR_NOT_PROVISIONED', message: 'Staff account is not provisioned' } });
      const updated = await database.query(
        `UPDATE public.products SET status = 'ARCHIVED', updated_at = now()
         WHERE id = $1 AND status <> 'ARCHIVED'
         RETURNING id, product_code AS "productCode", slug, name, status`,
        [productId.data],
      );
      if (!updated.rows[0]) return reply.code(404).send({ error: { code: 'PRODUCT_NOT_FOUND_OR_ARCHIVED', message: 'Product not found or already archived' } });
      await database.query(
        `INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, after_json, reason, correlation_id)
         VALUES ($1,'PRODUCT_ARCHIVED','PRODUCT',$2,$3::jsonb,'Product archived',$4)`,
        [actor.rows[0].id, productId.data, JSON.stringify(updated.rows[0]), request.id],
      );
      return reply.send({ data: updated.rows[0] });
    });

  app.post<{ Params: { productId: string; variantId: string } }>('/products/:productId/variants/:variantId/price',
    { preHandler: requirePermission(database, 'catalogue.product.write', globalScope) },
    async (request, reply) => {
      if (!database || !request.identity) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Catalogue admin is unavailable' } });
      const productId = z.string().uuid().safeParse(request.params.productId);
      const variantId = z.string().uuid().safeParse(request.params.variantId);
      const parsed = updatePriceSchema.safeParse(request.body);
      if (!productId.success || !variantId.success || !parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid price update' } });
      const client = await database.connect();
      try {
        await client.query('BEGIN');
        const actor = await client.query<{ id: string }>(
          "SELECT id FROM public.app_users WHERE auth_issuer = $1 AND auth_subject = $2 AND user_type = 'STAFF' AND status = 'ACTIVE' FOR SHARE",
          [request.identity.issuer, request.identity.subject],
        );
        if (!actor.rows[0]) { await client.query('ROLLBACK'); return reply.code(403).send({ error: { code: 'ACTOR_NOT_PROVISIONED', message: 'Staff account is not provisioned' } }); }
        const variant = await client.query<{ id: string }>(
          `SELECT pv.id FROM public.product_variants pv JOIN public.products p ON p.id = pv.product_id
           WHERE pv.id = $1 AND pv.product_id = $2 AND pv.status <> 'DISCONTINUED' AND p.status <> 'ARCHIVED'
           FOR UPDATE OF pv`,
          [variantId.data, productId.data],
        );
        if (!variant.rows[0]) { await client.query('ROLLBACK'); return reply.code(404).send({ error: { code: 'VARIANT_NOT_FOUND', message: 'Active product variant not found' } }); }
        const pending = await client.query('SELECT id FROM public.product_prices WHERE variant_id = $1 AND approved_at IS NULL AND effective_to IS NULL LIMIT 1 FOR UPDATE', [variantId.data]);
        if (pending.rows[0]) { await client.query('ROLLBACK'); return reply.code(409).send({ error: { code: 'PRICE_APPROVAL_PENDING', message: 'A price change is already awaiting approval' } }); }
        const current = await client.query<{ effective_from: Date }>(
          `SELECT effective_from FROM public.product_prices
           WHERE variant_id = $1 AND approved_at IS NOT NULL AND effective_to IS NULL ORDER BY effective_from DESC LIMIT 1 FOR UPDATE`,
          [variantId.data],
        );
        const effectiveFrom = new Date(Math.max(Date.now() + 1000, current.rows[0] ? new Date(current.rows[0].effective_from).getTime() + 1000 : 0));
        const inserted = await client.query(
          `INSERT INTO public.product_prices (variant_id, amount_minor, compare_at_minor, effective_from, created_by)
           VALUES ($1,$2,$3,$4,$5)
           RETURNING id, amount_minor::text AS "priceMinor", compare_at_minor::text AS "compareAtMinor", effective_from AS "effectiveFrom", 'PENDING_APPROVAL'::text AS "approvalStatus"`,
          [variantId.data, parsed.data.priceMinor, parsed.data.compareAtMinor ?? null, effectiveFrom, actor.rows[0].id],
        );
        await client.query(
          `INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, after_json, reason, correlation_id)
           VALUES ($1,'PRODUCT_PRICE_SUBMITTED_FOR_APPROVAL','PRODUCT_VARIANT',$2,$3::jsonb,'Effective-dated price update',$4)`,
          [actor.rows[0].id, variantId.data, JSON.stringify(inserted.rows[0]), request.id],
        );
        await client.query('COMMIT');
        return reply.send({ data: inserted.rows[0] });
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        request.log.error({ err: error }, 'Product price update failed');
        return reply.code(500).send({ error: { code: 'PRODUCT_PRICE_UPDATE_FAILED', message: 'Could not update product price' } });
      } finally { client.release(); }
    });

  app.get('/price-approvals',
    { preHandler: requirePermission(database, 'catalogue.price.approve', globalScope) },
    async (request, reply) => {
      if (!database) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Price approval queue is unavailable' } });
      const result = await database.query(
        `SELECT pp.id AS "priceId", p.id AS "productId", p.product_code AS "productCode",
          p.name AS "productName", pv.id AS "variantId", pv.sku, pv.variant_name AS "variantName",
          pp.amount_minor::text AS "priceMinor", pp.compare_at_minor::text AS "compareAtMinor",
          pp.effective_from AS "effectiveFrom", pp.created_at AS "submittedAt",
          maker.id AS "makerId", staff.employee_code AS "makerEmployeeCode"
         FROM public.product_prices pp
         JOIN public.product_variants pv ON pv.id = pp.variant_id
         JOIN public.products p ON p.id = pv.product_id
         LEFT JOIN public.app_users maker ON maker.id = pp.created_by
         LEFT JOIN public.staff_profiles staff ON staff.user_id = maker.id
         WHERE pp.approved_at IS NULL AND pp.effective_to IS NULL
         ORDER BY pp.created_at ASC, pp.id ASC
         LIMIT 100`,
      );
      return reply.send({ data: result.rows });
    });

  app.post<{ Params: { productId: string; variantId: string; priceId: string } }>(
    '/products/:productId/variants/:variantId/price/:priceId/approve',
    { preHandler: requirePermission(database, 'catalogue.price.approve', globalScope) },
    async (request, reply) => {
      if (!database || !request.identity) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Price approval is unavailable' } });
      const productId = z.string().uuid().safeParse(request.params.productId);
      const variantId = z.string().uuid().safeParse(request.params.variantId);
      const priceId = z.string().uuid().safeParse(request.params.priceId);
      if (!productId.success || !variantId.success || !priceId.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid price approval identifiers' } });
      const client = await database.connect();
      try {
        await client.query('BEGIN');
        const actor = await client.query<{ id: string }>(
          "SELECT id FROM public.app_users WHERE auth_issuer = $1 AND auth_subject = $2 AND user_type = 'STAFF' AND status = 'ACTIVE' FOR SHARE",
          [request.identity.issuer, request.identity.subject],
        );
        if (!actor.rows[0]) { await client.query('ROLLBACK'); return reply.code(403).send({ error: { code: 'ACTOR_NOT_PROVISIONED', message: 'Staff account is not provisioned' } }); }
        const pending = await client.query<{ id: string; created_by: string | null; effective_from: Date; amount_minor: string }>(
          `SELECT pp.id, pp.created_by, pp.effective_from, pp.amount_minor::text
           FROM public.product_prices pp
           JOIN public.product_variants pv ON pv.id = pp.variant_id
           WHERE pp.id = $1 AND pv.id = $2 AND pv.product_id = $3
             AND pp.approved_at IS NULL AND pp.effective_to IS NULL
           FOR UPDATE OF pp`,
          [priceId.data, variantId.data, productId.data],
        );
        const price = pending.rows[0];
        if (!price) { await client.query('ROLLBACK'); return reply.code(404).send({ error: { code: 'PENDING_PRICE_NOT_FOUND', message: 'Pending price change not found' } }); }
        if (price.created_by && price.created_by === actor.rows[0].id) {
          await client.query('ROLLBACK');
          return reply.code(409).send({ error: { code: 'MAKER_CHECKER_REQUIRED', message: 'A different staff member must approve this price' } });
        }
        const current = await client.query<{ id: string; effective_from: Date }>(
          `SELECT id, effective_from FROM public.product_prices
           WHERE variant_id = $1 AND approved_at IS NOT NULL AND effective_to IS NULL
           ORDER BY effective_from DESC LIMIT 1 FOR UPDATE`,
          [variantId.data],
        );
        if (current.rows[0]) {
          if (new Date(current.rows[0].effective_from).getTime() >= new Date(price.effective_from).getTime()) {
            await client.query('ROLLBACK');
            return reply.code(409).send({ error: { code: 'PRICE_EFFECTIVE_DATE_CONFLICT', message: 'Current price changed; submit a new price change' } });
          }
          await client.query('UPDATE public.product_prices SET effective_to = $2 WHERE id = $1', [current.rows[0].id, price.effective_from]);
        }
        const approved = await client.query(
          `UPDATE public.product_prices SET approved_by = $2, approved_at = now()
           WHERE id = $1 AND approved_at IS NULL
           RETURNING id, amount_minor::text AS "priceMinor", effective_from AS "effectiveFrom", approved_at AS "approvedAt"`,
          [price.id, actor.rows[0].id],
        );
        await client.query(
          `INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, after_json, reason, correlation_id)
           VALUES ($1,'PRODUCT_PRICE_APPROVED','PRODUCT_VARIANT',$2,$3::jsonb,'Maker-checker price approval',$4)`,
          [actor.rows[0].id, variantId.data, JSON.stringify({ priceId: price.id, amountMinor: price.amount_minor }), request.id],
        );
        await client.query('COMMIT');
        return reply.send({ data: approved.rows[0] });
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        request.log.error({ err: error }, 'Price approval failed');
        return reply.code(500).send({ error: { code: 'PRICE_APPROVAL_FAILED', message: 'Could not approve price' } });
      } finally { client.release(); }
    });

  app.post<{ Params: { productId: string } }>('/products/:productId/publish',
    { preHandler: requirePermission(database, 'catalogue.product.publish', globalScope) },
    async (request, reply) => {
      if (!database || !request.identity) return reply.code(503).send({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Catalogue admin is unavailable' } });
      const productId = z.string().uuid().safeParse(request.params.productId);
      if (!productId.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid product id' } });
      const client = await database.connect();
      try {
        await client.query('BEGIN');
        const actor = await client.query<{ id: string }>(
          "SELECT id FROM public.app_users WHERE auth_issuer = $1 AND auth_subject = $2 AND user_type = 'STAFF' AND status = 'ACTIVE' FOR SHARE",
          [request.identity.issuer, request.identity.subject],
        );
        if (!actor.rows[0]) { await client.query('ROLLBACK'); return reply.code(403).send({ error: { code: 'ACTOR_NOT_PROVISIONED', message: 'Staff account is not provisioned' } }); }
        const product = await client.query<{ id: string; status: string; created_by: string | null; updated_by: string | null }>(
          'SELECT id, status, created_by, updated_by FROM public.products WHERE id = $1 FOR UPDATE',
          [productId.data],
        );
        const row = product.rows[0];
        if (!row) { await client.query('ROLLBACK'); return reply.code(404).send({ error: { code: 'PRODUCT_NOT_FOUND', message: 'Product not found' } }); }
        if (!['DRAFT','IN_REVIEW'].includes(row.status)) { await client.query('ROLLBACK'); return reply.code(409).send({ error: { code: 'PRODUCT_STATE_CONFLICT', message: 'Product cannot be published from its current state' } }); }
        const makerId = row.updated_by ?? row.created_by;
        if (makerId && makerId === actor.rows[0].id) {
          await client.query('ROLLBACK');
          return reply.code(409).send({ error: { code: 'MAKER_CHECKER_REQUIRED', message: 'A different staff member must approve this product' } });
        }
        const completeness = await client.query<{ variant_count: number; priced_count: number; weighted_count: number; category_count: number; missing_product_attributes: number; missing_variant_attributes: number }>(
          `SELECT count(DISTINCT pv.id)::int AS variant_count,
            count(DISTINCT CASE WHEN pp.id IS NOT NULL THEN pv.id END)::int AS priced_count,
            count(DISTINCT CASE WHEN pv.weight_g IS NOT NULL THEN pv.id END)::int AS weighted_count,
            (SELECT count(*)::int FROM public.product_category_map pcm WHERE pcm.product_id = p.id) AS category_count,
            (SELECT count(*)::int FROM public.attribute_definitions ad
             WHERE ad.applies_to = 'PRODUCT' AND ad.active = true AND ad.required = true
               AND NOT EXISTS (SELECT 1 FROM public.product_attribute_values pav
                 WHERE pav.product_id = p.id AND pav.attribute_id = ad.id)) AS missing_product_attributes,
            (SELECT count(*)::int FROM public.product_variants v
             JOIN public.attribute_definitions ad ON ad.applies_to = 'VARIANT' AND ad.active = true AND ad.required = true
             WHERE v.product_id = p.id AND v.status = 'ACTIVE'
               AND NOT EXISTS (SELECT 1 FROM public.variant_attribute_values vav
                 WHERE vav.variant_id = v.id AND vav.attribute_id = ad.id)) AS missing_variant_attributes
           FROM public.products p
           LEFT JOIN public.product_variants pv ON pv.product_id = p.id AND pv.status = 'ACTIVE'
           LEFT JOIN public.product_prices pp ON pp.variant_id = pv.id AND pp.approved_at IS NOT NULL
             AND pp.effective_from <= now() AND (pp.effective_to IS NULL OR pp.effective_to > now())
           WHERE p.id = $1 GROUP BY p.id`,
          [productId.data],
        );
        const complete = completeness.rows[0];
        if (!complete || complete.variant_count < 1 || complete.priced_count !== complete.variant_count
          || complete.weighted_count !== complete.variant_count || complete.category_count < 1
          || complete.missing_product_attributes > 0 || complete.missing_variant_attributes > 0) {
          await client.query('ROLLBACK');
          return reply.code(422).send({ error: { code: 'PRODUCT_INCOMPLETE', message: 'Product needs approved prices, shipping weights, category membership and all required product/variant attributes' } });
        }
        const updated = await client.query(
          `UPDATE public.products SET status = 'ACTIVE', approved_by = $2, approved_at = now(),
            published_at = COALESCE(published_at, now()), updated_at = now()
           WHERE id = $1 RETURNING id, product_code AS "productCode", slug, name, status, published_at AS "publishedAt"`,
          [productId.data, actor.rows[0].id],
        );
        await client.query(
          `INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, after_json, reason, correlation_id)
           VALUES ($1,'PRODUCT_PUBLISHED','PRODUCT',$2,$3::jsonb,'Maker-checker product publication',$4)`,
          [actor.rows[0].id, productId.data, JSON.stringify({ status: 'ACTIVE', makerId }), request.id],
        );
        await client.query('COMMIT');
        return reply.send({ data: updated.rows[0] });
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        request.log.error({ err: error }, 'Product publication failed');
        return reply.code(500).send({ error: { code: 'PRODUCT_PUBLISH_FAILED', message: 'Could not publish product' } });
      } finally { client.release(); }
    });

};
