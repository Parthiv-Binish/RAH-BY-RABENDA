import type { FastifyPluginAsync } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { requireIdentity } from '../identity/oidc.js';

type Options = { database: Pool | null };
const preflightSchema = z.strictObject({
  shippingAddressId: z.string().uuid(),
  billingAddressId: z.string().uuid().optional(),
});

async function resolveCustomer(database: Pool, issuer: string, subject: string): Promise<string | null> {
  const result = await database.query<{ id: string }>(
    "SELECT id FROM public.app_users WHERE auth_issuer = $1 AND auth_subject = $2 AND user_type = 'CUSTOMER' AND status = 'ACTIVE' LIMIT 1",
    [issuer, subject],
  );
  return result.rows[0]?.id ?? null;
}

export const checkoutRoutes: FastifyPluginAsync<Options> = async (app, { database }) => {
  app.addHook('preHandler', requireIdentity);

  app.post('/preflight', async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'CHECKOUT_UNAVAILABLE', message: 'Checkout is temporarily unavailable' } });
    const parsed = preflightSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'A valid shipping address is required' } });
    const customerId = await resolveCustomer(database, request.identity.issuer, request.identity.subject);
    if (!customerId) return reply.code(403).send({ error: { code: 'CUSTOMER_NOT_PROVISIONED', message: 'Customer account is not provisioned' } });

    try {
      const addressIds = [...new Set([parsed.data.shippingAddressId, parsed.data.billingAddressId ?? parsed.data.shippingAddressId])];
      const addresses = await database.query<{ id: string; address_type: string }>(
        "SELECT id, address_type FROM public.customer_addresses WHERE customer_id = $1 AND status = 'ACTIVE' AND id = ANY($2::uuid[])",
        [customerId, addressIds],
      );
      if (addresses.rows.length !== addressIds.length) return reply.code(422).send({ error: { code: 'CHECKOUT_ADDRESS_INVALID', message: 'Select active saved shipping and billing addresses' } });

      const cart = await database.query<{ id: string }>(
        "SELECT id FROM public.carts WHERE customer_id = $1 AND status = 'ACTIVE' AND expires_at > now() ORDER BY created_at DESC LIMIT 1",
        [customerId],
      );
      if (!cart.rows[0]) return reply.code(422).send({ error: { code: 'CART_EMPTY', message: 'Your cart is empty' } });

      const lines = await database.query<{
        variantId: string; sku: string; productName: string; variantName: string | null;
        quantity: number; unitPriceMinor: string | null; gstRate: string | null; taxCategoryCode: string | null;
        availableQuantity: string;
      }>(
        `SELECT pv.id AS "variantId", pv.sku, p.name AS "productName", pv.variant_name AS "variantName",
          ci.quantity,
          (SELECT pp.amount_minor FROM public.product_prices pp
           WHERE pp.variant_id = pv.id AND pp.effective_from <= now()
             AND (pp.effective_to IS NULL OR pp.effective_to > now())
           ORDER BY pp.effective_from DESC LIMIT 1)::text AS "unitPriceMinor",
          tc.gst_rate::text AS "gstRate", tc.code AS "taxCategoryCode",
          COALESCE((SELECT SUM(sb.available_qty) FROM public.stock_balances sb
            JOIN public.warehouses w ON w.id = sb.warehouse_id AND w.active = true
            WHERE sb.variant_id = pv.id), 0)::text AS "availableQuantity"
         FROM public.cart_items ci
         JOIN public.product_variants pv ON pv.id = ci.variant_id AND pv.status = 'ACTIVE'
         JOIN public.products p ON p.id = pv.product_id AND p.status = 'ACTIVE'
         LEFT JOIN public.tax_categories tc ON tc.id = p.tax_category_id AND tc.active = true
           AND (tc.effective_from IS NULL OR tc.effective_from <= CURRENT_DATE)
           AND (tc.effective_to IS NULL OR tc.effective_to >= CURRENT_DATE)
         WHERE ci.cart_id = $1 ORDER BY ci.created_at`,
        [cart.rows[0].id],
      );

      const blockers: { code: string; message: string; variantId?: string }[] = [];
      if (lines.rows.length === 0) blockers.push({ code: 'CART_EMPTY', message: 'Your cart is empty' });
      let subtotalMinor = 0;
      const items = lines.rows.map((line) => {
        const quantity = Number(line.quantity);
        const unitPriceMinor = line.unitPriceMinor === null ? null : Number(line.unitPriceMinor);
        const availableQuantity = Number(line.availableQuantity);
        if (unitPriceMinor === null || !Number.isSafeInteger(unitPriceMinor) || unitPriceMinor <= 0) {
          blockers.push({ code: 'PRICE_UNAVAILABLE', message: 'A current price is unavailable', variantId: line.variantId });
        } else {
          const lineSubtotal = unitPriceMinor * quantity;
          if (!Number.isSafeInteger(lineSubtotal) || !Number.isSafeInteger(subtotalMinor + lineSubtotal)) {
            blockers.push({ code: 'PRICE_OUT_OF_RANGE', message: 'A cart total exceeds the supported range', variantId: line.variantId });
          } else subtotalMinor += lineSubtotal;
        }
        if (availableQuantity < quantity) blockers.push({ code: 'INSUFFICIENT_STOCK', message: 'One or more items do not have sufficient available stock', variantId: line.variantId });
        if (line.gstRate === null || line.taxCategoryCode === null) blockers.push({ code: 'TAX_CATEGORY_UNCONFIGURED', message: 'A product is missing an active GST tax category', variantId: line.variantId });
        return { variantId: line.variantId, sku: line.sku, productName: line.productName, variantName: line.variantName,
          quantity, unitPriceMinor, lineSubtotalMinor: unitPriceMinor === null ? null : unitPriceMinor * quantity,
          availableQuantity, taxCategoryCode: line.taxCategoryCode, configuredGstRate: line.gstRate };
      });

      // Tax inclusion/place-of-supply policy and courier serviceability/rates are not configured.
      // Deliberately do not manufacture a payable total or create an order until these rules exist.
      blockers.push({ code: 'TAX_TREATMENT_NOT_CONFIGURED', message: 'Finance must configure GST inclusive/exclusive treatment and place-of-supply rules before checkout can be priced' });
      blockers.push({ code: 'SHIPPING_RATE_UNAVAILABLE', message: 'A live courier serviceability and shipping-rate quote is required before checkout' });

      return reply.send({ data: {
        currency: 'INR', subtotalMinor, items,
        addressSelection: { shippingAddressId: parsed.data.shippingAddressId, billingAddressId: parsed.data.billingAddressId ?? parsed.data.shippingAddressId },
        pricingStatus: 'PREVIEW_ONLY', canPlaceOrder: false, grandTotalMinor: null, blockers,
      } });
    } catch (error) {
      request.log.error({ err: error }, 'Checkout preflight failed');
      return reply.code(503).send({ error: { code: 'CHECKOUT_UNAVAILABLE', message: 'Could not validate checkout details' } });
    }
  });
};
