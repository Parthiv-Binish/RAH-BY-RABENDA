import type { FastifyPluginAsync } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import { z } from 'zod';
import { requireIdentity } from '../identity/oidc.js';
import { cartItemCreateSchema, cartItemUpdateSchema } from './schemas.js';

type Options = { database: Pool | null };
async function getCustomerId(database: Pool, issuer: string, subject: string): Promise<string | null> {
  const result = await database.query<{ id: string }>(
    "SELECT id FROM public.app_users WHERE auth_issuer = $1 AND auth_subject = $2 AND user_type = 'CUSTOMER' AND status = 'ACTIVE' LIMIT 1",
    [issuer, subject],
  );
  return result.rows[0]?.id ?? null;
}
async function getOrCreateCart(client: PoolClient, customerId: string): Promise<string> {
  await client.query("UPDATE public.carts SET status = 'EXPIRED' WHERE customer_id = $1 AND status = 'ACTIVE' AND expires_at <= now()", [customerId]);
  await client.query("INSERT INTO public.carts (customer_id) VALUES ($1) ON CONFLICT DO NOTHING", [customerId]);
  const result = await client.query<{ id: string }>("SELECT id FROM public.carts WHERE customer_id = $1 AND status = 'ACTIVE' AND expires_at > now() LIMIT 1", [customerId]);
  if (!result.rows[0]) throw new Error('Could not create active cart');
  return result.rows[0].id;
}

export const cartRoutes: FastifyPluginAsync<Options> = async (app, { database }) => {
  app.addHook('preHandler', requireIdentity);

  app.get('/', async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'CART_UNAVAILABLE', message: 'Cart is temporarily unavailable' } });
    try {
      const customerId = await getCustomerId(database, request.identity.issuer, request.identity.subject);
      if (!customerId) return reply.code(403).send({ error: { code: 'CUSTOMER_NOT_PROVISIONED', message: 'Customer account is not provisioned' } });
      const cartResult = await database.query<{ id: string }>("SELECT id FROM public.carts WHERE customer_id = $1 AND status = 'ACTIVE' AND expires_at > now() LIMIT 1", [customerId]);
      const cartId = cartResult.rows[0]?.id;
      if (!cartId) return reply.send({ data: { id: null, items: [], subtotalMinor: 0, currency: 'INR' } });
      const items = await database.query(
        `SELECT ci.id, ci.variant_id AS "variantId", ci.quantity, pv.sku, pv.variant_name AS "variantName",
          p.slug AS "productSlug", p.name AS "productName",
          (SELECT pp.amount_minor FROM public.product_prices pp WHERE pp.variant_id = pv.id AND pp.approved_at IS NOT NULL
            AND pp.effective_from <= now() AND (pp.effective_to IS NULL OR pp.effective_to > now())
            ORDER BY pp.effective_from DESC LIMIT 1) AS "unitPriceMinor"
         FROM public.cart_items ci JOIN public.product_variants pv ON pv.id = ci.variant_id
         JOIN public.products p ON p.id = pv.product_id
         WHERE ci.cart_id = $1 ORDER BY ci.created_at`,
        [cartId],
      );
      const subtotalMinor = items.rows.reduce((sum, item) => sum + Number(item.unitPriceMinor ?? 0) * Number(item.quantity), 0);
      return reply.send({ data: { id: cartId, items: items.rows, subtotalMinor, currency: 'INR' } });
    } catch (error) {
      request.log.error({ err: error }, 'Failed to load customer cart');
      return reply.code(503).send({ error: { code: 'CART_UNAVAILABLE', message: 'Cart is temporarily unavailable' } });
    }
  });

  app.post('/items', async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'CART_UNAVAILABLE', message: 'Cart is temporarily unavailable' } });
    const parsed = cartItemCreateSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid cart item' } });
    const customerId = await getCustomerId(database, request.identity.issuer, request.identity.subject);
    if (!customerId) return reply.code(403).send({ error: { code: 'CUSTOMER_NOT_PROVISIONED', message: 'Customer account is not provisioned' } });
    const client = await database.connect();
    try {
      await client.query('BEGIN');
      const variant = await client.query(
        "SELECT pv.id FROM public.product_variants pv JOIN public.products p ON p.id = pv.product_id WHERE pv.id = $1 AND pv.status = 'ACTIVE' AND p.status = 'ACTIVE' FOR SHARE OF pv, p",
        [parsed.data.variantId],
      );
      if (!variant.rows[0]) { await client.query('ROLLBACK'); return reply.code(404).send({ error: { code: 'VARIANT_UNAVAILABLE', message: 'This item is not available' } }); }
      const cartId = await getOrCreateCart(client, customerId);
      const existing = await client.query<{ quantity: number }>('SELECT quantity FROM public.cart_items WHERE cart_id = $1 AND variant_id = $2 FOR UPDATE', [cartId, parsed.data.variantId]);
      const nextQuantity = Number(existing.rows[0]?.quantity ?? 0) + parsed.data.quantity;
      if (nextQuantity > 10) { await client.query('ROLLBACK'); return reply.code(422).send({ error: { code: 'QUANTITY_LIMIT', message: 'Maximum 10 units per variant in a cart' } }); }
      await client.query(
        `INSERT INTO public.cart_items (cart_id, variant_id, quantity) VALUES ($1, $2, $3)
         ON CONFLICT (cart_id, variant_id) DO UPDATE SET quantity = EXCLUDED.quantity, updated_at = now()`,
        [cartId, parsed.data.variantId, nextQuantity],
      );
      await client.query('COMMIT');
      return reply.code(200).send({ data: { cartId, variantId: parsed.data.variantId, quantity: nextQuantity } });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      request.log.error({ err: error }, 'Failed to add cart item');
      return reply.code(500).send({ error: { code: 'CART_UPDATE_FAILED', message: 'Could not update cart' } });
    } finally { client.release(); }
  });


  // Absolute quantity update for safe browser-bag synchronisation. Repeating this
  // request cannot increment quantity or duplicate a cart line.
  app.put<{ Params: { variantId: string } }>('/items/variant/:variantId', async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'CART_UNAVAILABLE', message: 'Cart is temporarily unavailable' } });
    const parsedId = z.string().uuid().safeParse(request.params.variantId);
    const parsedBody = z.strictObject({ quantity: z.number().int().min(1).max(10) }).safeParse(request.body);
    if (!parsedId.success || !parsedBody.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid variant or cart quantity' } });
    const customerId = await getCustomerId(database, request.identity.issuer, request.identity.subject);
    if (!customerId) return reply.code(403).send({ error: { code: 'CUSTOMER_NOT_PROVISIONED', message: 'Customer account is not provisioned' } });
    const client = await database.connect();
    try {
      await client.query('BEGIN');
      const variant = await client.query(
        "SELECT pv.id FROM public.product_variants pv JOIN public.products p ON p.id = pv.product_id WHERE pv.id = $1 AND pv.status = 'ACTIVE' AND p.status = 'ACTIVE' FOR SHARE OF pv, p",
        [parsedId.data],
      );
      if (!variant.rows[0]) {
        await client.query('ROLLBACK');
        return reply.code(404).send({ error: { code: 'VARIANT_UNAVAILABLE', message: 'This item is not available' } });
      }
      const cartId = await getOrCreateCart(client, customerId);
      const result = await client.query(
        `INSERT INTO public.cart_items (cart_id, variant_id, quantity) VALUES ($1,$2,$3)
         ON CONFLICT (cart_id, variant_id) DO UPDATE SET quantity = EXCLUDED.quantity, updated_at = now()
         RETURNING id, variant_id AS "variantId", quantity`,
        [cartId, parsedId.data, parsedBody.data.quantity],
      );
      await client.query('COMMIT');
      return reply.send({ data: result.rows[0] });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      request.log.error({ err: error }, 'Failed to synchronise cart item quantity');
      return reply.code(500).send({ error: { code: 'CART_UPDATE_FAILED', message: 'Could not synchronise cart item' } });
    } finally { client.release(); }
  });

  app.patch<{ Params: { itemId: string } }>('/items/:itemId', async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'CART_UNAVAILABLE', message: 'Cart is temporarily unavailable' } });
    const parsedId = z.string().uuid().safeParse(request.params.itemId);
    const parsedBody = cartItemUpdateSchema.safeParse(request.body);
    if (!parsedId.success || !parsedBody.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid cart item update' } });
    const customerId = await getCustomerId(database, request.identity.issuer, request.identity.subject);
    if (!customerId) return reply.code(403).send({ error: { code: 'CUSTOMER_NOT_PROVISIONED', message: 'Customer account is not provisioned' } });
    const result = await database.query(
      `UPDATE public.cart_items ci SET quantity = $1, updated_at = now()
       FROM public.carts c WHERE ci.id = $2 AND ci.cart_id = c.id AND c.customer_id = $3 AND c.status = 'ACTIVE'
       RETURNING ci.id, ci.quantity`,
      [parsedBody.data.quantity, parsedId.data, customerId],
    );
    if (!result.rows[0]) return reply.code(404).send({ error: { code: 'CART_ITEM_NOT_FOUND', message: 'Cart item not found' } });
    return reply.send({ data: result.rows[0] });
  });

  app.delete<{ Params: { itemId: string } }>('/items/:itemId', async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'CART_UNAVAILABLE', message: 'Cart is temporarily unavailable' } });
    const parsedId = z.string().uuid().safeParse(request.params.itemId);
    if (!parsedId.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid cart item id' } });
    const customerId = await getCustomerId(database, request.identity.issuer, request.identity.subject);
    if (!customerId) return reply.code(403).send({ error: { code: 'CUSTOMER_NOT_PROVISIONED', message: 'Customer account is not provisioned' } });
    const result = await database.query(
      `DELETE FROM public.cart_items ci USING public.carts c
       WHERE ci.id = $1 AND ci.cart_id = c.id AND c.customer_id = $2 AND c.status = 'ACTIVE' RETURNING ci.id`,
      [parsedId.data, customerId],
    );
    if (!result.rows[0]) return reply.code(404).send({ error: { code: 'CART_ITEM_NOT_FOUND', message: 'Cart item not found' } });
    return reply.code(204).send();
  });
};
