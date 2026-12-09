import type { FastifyPluginAsync } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { calculateGst } from '../checkout-pricing/gst.js';
import { hashIdempotencyRequest } from '../checkout/idempotency.js';
import { requireIdentity } from '../identity/oidc.js';
import { findWarehouseForCart } from '../inventory/warehouse-allocation.js';
import { requestShippingQuote, type CourierProvider } from './courier.js';

type Options = { database: Pool | null; courierProvider: CourierProvider | null };
const quoteSchema = z.strictObject({
  shippingAddressId: z.string().uuid(),
  paymentMode: z.enum(['PREPAID', 'COD']).default('PREPAID'),
});

async function resolveCustomer(database: Pool, issuer: string, subject: string): Promise<string | null> {
  const result = await database.query<{ id: string }>(
    "SELECT id FROM public.app_users WHERE auth_issuer = $1 AND auth_subject = $2 AND user_type = 'CUSTOMER' AND status = 'ACTIVE' LIMIT 1",
    [issuer, subject],
  );
  return result.rows[0]?.id ?? null;
}

export const shippingQuoteRoutes: FastifyPluginAsync<Options> = async (app, { database, courierProvider }) => {
  app.addHook('preHandler', requireIdentity);

  app.post('/quote', async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'SHIPPING_QUOTE_UNAVAILABLE', message: 'Shipping quotes are unavailable' } });
    const parsed = quoteSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid shipping quote request' } });
    const customerId = await resolveCustomer(database, request.identity.issuer, request.identity.subject);
    if (!customerId) return reply.code(403).send({ error: { code: 'CUSTOMER_NOT_PROVISIONED', message: 'Customer account is not provisioned' } });

    try {
      const address = await database.query<{ postalCode: string; stateId: string }>(
        `SELECT pc.code AS "postalCode", s.id AS "stateId"
         FROM public.customer_addresses a
         JOIN public.post_offices po ON po.id = a.post_office_id
         JOIN public.postal_codes pc ON pc.id = po.postal_code_id
         JOIN public.districts d ON d.id = po.district_id
         JOIN public.states s ON s.id = d.state_id
         WHERE a.id = $1 AND a.customer_id = $2 AND a.status = 'ACTIVE'`,
        [parsed.data.shippingAddressId, customerId],
      );
      if (!address.rows[0]) return reply.code(422).send({ error: { code: 'SHIPPING_ADDRESS_INVALID', message: 'Select an active saved shipping address' } });

      const cart = await database.query<{ id: string }>(
        "SELECT id FROM public.carts WHERE customer_id = $1 AND status = 'ACTIVE' AND expires_at > now() LIMIT 1",
        [customerId],
      );
      if (!cart.rows[0]) return reply.code(422).send({ error: { code: 'CART_EMPTY', message: 'Your cart is empty' } });
      const allocation = await findWarehouseForCart(database, cart.rows[0].id);
      if (!allocation) return reply.code(422).send({ error: { code: 'WAREHOUSE_ALLOCATION_UNAVAILABLE', message: 'No single active warehouse can fulfil the complete cart with known shipment weights' } });

      const policy = await database.query<{
        id: string; sellerStateId: string; priceTaxMode: 'INCLUSIVE' | 'EXCLUSIVE';
        shippingTaxMode: 'INCLUSIVE' | 'EXCLUSIVE'; shippingTaxCategoryId: string;
        shippingGstRate: string;
      }>(
        `SELECT p.id, p.seller_state_id AS "sellerStateId", p.price_tax_mode AS "priceTaxMode",
          p.shipping_tax_mode AS "shippingTaxMode", p.shipping_tax_category_id AS "shippingTaxCategoryId",
          tc.gst_rate::text AS "shippingGstRate"
         FROM public.checkout_pricing_policies p
         JOIN public.tax_categories tc ON tc.id = p.shipping_tax_category_id
         WHERE p.status = 'ACTIVE' AND p.effective_from <= CURRENT_DATE
           AND (p.effective_to IS NULL OR p.effective_to >= CURRENT_DATE)
           AND tc.active = true AND (tc.effective_from IS NULL OR tc.effective_from <= CURRENT_DATE)
           AND (tc.effective_to IS NULL OR tc.effective_to >= CURRENT_DATE)
         LIMIT 1`,
      );
      if (!policy.rows[0]) return reply.code(422).send({ error: { code: 'TAX_POLICY_UNAVAILABLE', message: 'Finance must activate a valid checkout tax policy before shipping can be quoted' } });

      const merchandise = await database.query<{
        variantId: string; quantity: number; unitPriceMinor: string | null; gstRate: string | null;
      }>(
        `SELECT ci.variant_id AS "variantId", ci.quantity,
          (SELECT pp.amount_minor FROM public.product_prices pp WHERE pp.variant_id = pv.id AND pp.approved_at IS NOT NULL AND pp.approved_at IS NOT NULL
           AND pp.effective_from <= now() AND (pp.effective_to IS NULL OR pp.effective_to > now())
           ORDER BY pp.effective_from DESC LIMIT 1)::text AS "unitPriceMinor",
          tc.gst_rate::text AS "gstRate"
         FROM public.cart_items ci
         JOIN public.product_variants pv ON pv.id = ci.variant_id AND pv.status = 'ACTIVE'
         JOIN public.products p ON p.id = pv.product_id AND p.status = 'ACTIVE'
         JOIN public.tax_categories tc ON tc.id = p.tax_category_id AND tc.active = true
           AND (tc.effective_from IS NULL OR tc.effective_from <= CURRENT_DATE)
           AND (tc.effective_to IS NULL OR tc.effective_to >= CURRENT_DATE)
         WHERE ci.cart_id = $1`,
        [cart.rows[0].id],
      );
      const cartLineCount = await database.query<{ count: string }>('SELECT count(*)::text AS count FROM public.cart_items WHERE cart_id = $1', [cart.rows[0].id]);
      if (merchandise.rows.length === 0 || Number(cartLineCount.rows[0]?.count ?? 0) !== merchandise.rows.length) {
        return reply.code(422).send({ error: { code: 'CART_ITEM_UNAVAILABLE', message: 'Every cart item must be active and have a valid tax category before shipping can be quoted' } });
      }
      let declaredValueMinor = 0;
      for (const item of merchandise.rows) {
        const price = item.unitPriceMinor === null ? null : Number(item.unitPriceMinor);
        if (price === null || !Number.isSafeInteger(price) || price <= 0 || item.gstRate === null) {
          return reply.code(422).send({ error: { code: 'MERCHANDISE_PRICE_UNAVAILABLE', message: 'Every item needs an active price and GST category before shipping can be quoted' } });
        }
        const lineAmount = price * Number(item.quantity);
        if (!Number.isSafeInteger(lineAmount)) return reply.code(422).send({ error: { code: 'DECLARED_VALUE_OUT_OF_RANGE', message: 'A cart line amount is too large' } });
        const line = calculateGst({
          amountMinor: lineAmount, gstRate: item.gstRate,
          priceTaxMode: policy.rows[0].priceTaxMode,
          intraState: address.rows[0].stateId === policy.rows[0].sellerStateId,
        });
        declaredValueMinor += line.grossMinor;
        if (!Number.isSafeInteger(declaredValueMinor)) return reply.code(422).send({ error: { code: 'DECLARED_VALUE_OUT_OF_RANGE', message: 'Declared shipment value is too large' } });
      }

      const cartSnapshotHash = hashIdempotencyRequest(merchandise.rows.map((item) => ({ variantId: item.variantId, quantity: item.quantity, unitPriceMinor: item.unitPriceMinor, gstRate: item.gstRate })));
      const shipping = await requestShippingQuote(courierProvider, {
        pickupPostalCode: allocation.pickupPostalCode,
        deliveryPostalCode: address.rows[0].postalCode,
        weightGrams: allocation.totalWeightGrams,
        declaredValueMinor,
        paymentMode: parsed.data.paymentMode,
      });
      if (!shipping.available) {
        const code = shipping.reason === 'PROVIDER_NOT_CONFIGURED' ? 'COURIER_PROVIDER_NOT_CONFIGURED' : 'DESTINATION_NOT_SERVICEABLE';
        return reply.code(shipping.reason === 'PROVIDER_NOT_CONFIGURED' ? 503 : 422)
          .send({ error: { code, message: shipping.reason === 'PROVIDER_NOT_CONFIGURED' ? 'No courier provider is configured' : 'No courier service is available for this destination' } });
      }

      const shippingTax = calculateGst({
        amountMinor: shipping.quote.amountMinor as number,
        gstRate: policy.rows[0].shippingGstRate,
        priceTaxMode: policy.rows[0].shippingTaxMode,
        intraState: address.rows[0].stateId === policy.rows[0].sellerStateId,
      });
      const created = await database.query(
        `INSERT INTO public.checkout_shipping_quotes
          (customer_id, cart_id, warehouse_id, provider, provider_quote_reference, service_code,
           pickup_postal_code, delivery_postal_code, weight_grams, declared_value_minor,
           shipping_minor, shipping_tax_minor, shipping_tax_inclusive, shipping_tax_category_id,
           gst_rate, taxable_minor, cgst_minor, sgst_minor, igst_minor, expires_at,
           pricing_policy_id, price_tax_mode, shipping_tax_mode, cart_snapshot_hash)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24)
         RETURNING id, provider, service_code AS "serviceCode", shipping_minor AS "shippingMinor",
           shipping_tax_minor AS "shippingTaxMinor", shipping_tax_inclusive AS "shippingTaxInclusive",
           cgst_minor AS "cgstMinor", sgst_minor AS "sgstMinor", igst_minor AS "igstMinor",
           expires_at AS "expiresAt"`,
        [customerId, cart.rows[0].id, allocation.warehouseId, shipping.quote.provider,
          shipping.quote.quoteReference, shipping.quote.serviceCode, allocation.pickupPostalCode,
          address.rows[0].postalCode, allocation.totalWeightGrams, declaredValueMinor,
          shipping.quote.amountMinor, shippingTax.taxMinor, policy.rows[0].shippingTaxMode === 'INCLUSIVE',
          policy.rows[0].shippingTaxCategoryId, policy.rows[0].shippingGstRate, shippingTax.taxableMinor,
          shippingTax.cgstMinor, shippingTax.sgstMinor, shippingTax.igstMinor, shipping.quote.expiresAt, policy.rows[0].id,
          policy.rows[0].priceTaxMode, policy.rows[0].shippingTaxMode, cartSnapshotHash],
      );
      return reply.code(201).send({ data: { ...created.rows[0], totalShippingDueMinor: shippingTax.grossMinor, currency: 'INR' } });
    } catch (error) {
      request.log.error({ err: error }, 'Shipping quote creation failed');
      return reply.code(503).send({ error: { code: 'SHIPPING_QUOTE_FAILED', message: 'Could not obtain a shipping quote' } });
    }
  });
};
