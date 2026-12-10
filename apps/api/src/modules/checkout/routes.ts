import type { FastifyPluginAsync } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { requireIdentity } from '../identity/oidc.js';
import { paymentProviderBlocker } from './payment-gate.js';
import { calculateGst } from '../checkout-pricing/gst.js';

type Options = { database: Pool | null; paymentsEnabled: boolean };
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

export const checkoutRoutes: FastifyPluginAsync<Options> = async (app, { database, paymentsEnabled }) => {
  app.addHook('preHandler', requireIdentity);

  app.post('/preflight', async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'CHECKOUT_UNAVAILABLE', message: 'Checkout is temporarily unavailable' } });
    const parsed = preflightSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'A valid shipping address is required' } });
    const customerId = await resolveCustomer(database, request.identity.issuer, request.identity.subject);
    if (!customerId) return reply.code(403).send({ error: { code: 'CUSTOMER_NOT_PROVISIONED', message: 'Customer account is not provisioned' } });

    try {
      const addressIds = [...new Set([parsed.data.shippingAddressId, parsed.data.billingAddressId ?? parsed.data.shippingAddressId])];
      const addresses = await database.query<{ id: string; address_type: string; state_id: string }>(
        `SELECT a.id, a.address_type, s.id AS state_id
         FROM public.customer_addresses a
         JOIN public.post_offices po ON po.id = a.post_office_id
         JOIN public.districts d ON d.id = po.district_id
         JOIN public.states s ON s.id = d.state_id
         WHERE a.customer_id = $1 AND a.status = 'ACTIVE' AND a.id = ANY($2::uuid[])`,
        [customerId, addressIds],
      );
      if (addresses.rows.length !== addressIds.length) return reply.code(422).send({ error: { code: 'CHECKOUT_ADDRESS_INVALID', message: 'Select active saved shipping and billing addresses' } });

      const shippingAddress = addresses.rows.find((address) => address.id === parsed.data.shippingAddressId);
      const policyResult = await database.query<{
        id: string; code: string; seller_state_id: string; price_tax_mode: 'INCLUSIVE' | 'EXCLUSIVE';
        shipping_tax_category_code: string; shipping_gst_rate: string;
      }>(
        `SELECT p.id, p.code, p.seller_state_id, p.price_tax_mode,
          tc.code AS shipping_tax_category_code, tc.gst_rate::text AS shipping_gst_rate
         FROM public.checkout_pricing_policies p
         JOIN public.tax_categories tc ON tc.id = p.shipping_tax_category_id
         WHERE p.status = 'ACTIVE' AND p.effective_from <= CURRENT_DATE
           AND (p.effective_to IS NULL OR p.effective_to >= CURRENT_DATE)
           AND tc.active = true
           AND (tc.effective_from IS NULL OR tc.effective_from <= CURRENT_DATE)
           AND (tc.effective_to IS NULL OR tc.effective_to >= CURRENT_DATE)
         LIMIT 1`,
      );
      const taxPolicy = policyResult.rows[0] ?? null;

      const cart = await database.query<{ id: string }>(
        "SELECT id FROM public.carts WHERE customer_id = $1 AND status = 'ACTIVE' AND expires_at > now() ORDER BY created_at DESC LIMIT 1",
        [customerId],
      );
      if (!cart.rows[0]) return reply.code(422).send({ error: { code: 'CART_EMPTY', message: 'Your cart is empty' } });

      const lines = await database.query<{
        variantId: string; sku: string | null; productName: string | null; variantName: string | null;
        variantStatus: string | null; productStatus: string | null;
        quantity: number; weightGrams: number | null; unitPriceMinor: string | null; gstRate: string | null; taxCategoryCode: string | null;
        availableQuantity: string;
      }>(
        `SELECT ci.variant_id AS "variantId", pv.sku, p.name AS "productName", pv.variant_name AS "variantName",
          pv.status AS "variantStatus", p.status AS "productStatus", pv.weight_g AS "weightGrams", ci.quantity,
          (SELECT pp.amount_minor FROM public.product_prices pp
           WHERE pp.variant_id = pv.id AND pp.approved_at IS NOT NULL AND pp.effective_from <= now()
             AND (pp.effective_to IS NULL OR pp.effective_to > now())
           ORDER BY pp.effective_from DESC LIMIT 1)::text AS "unitPriceMinor",
          tc.gst_rate::text AS "gstRate", tc.code AS "taxCategoryCode",
          COALESCE((SELECT SUM(sb.available_qty) FROM public.stock_balances sb
            JOIN public.warehouses w ON w.id = sb.warehouse_id AND w.active = true
            WHERE sb.variant_id = pv.id), 0)::text AS "availableQuantity"
         FROM public.cart_items ci
         LEFT JOIN public.product_variants pv ON pv.id = ci.variant_id
         LEFT JOIN public.products p ON p.id = pv.product_id
         LEFT JOIN public.tax_categories tc ON tc.id = p.tax_category_id AND tc.active = true
           AND (tc.effective_from IS NULL OR tc.effective_from <= CURRENT_DATE)
           AND (tc.effective_to IS NULL OR tc.effective_to >= CURRENT_DATE)
         WHERE ci.cart_id = $1 ORDER BY ci.created_at`,
        [cart.rows[0].id],
      );

      const blockers: { code: string; message: string; variantId?: string }[] = [];
      const paymentBlocker = paymentProviderBlocker(paymentsEnabled);
      if (paymentBlocker) blockers.push({ code: paymentBlocker.code, message: paymentBlocker.message });
      if (lines.rows.length === 0) blockers.push({ code: 'CART_EMPTY', message: 'Your cart is empty' });
      let subtotalMinor = 0;
      let taxMinor = 0;
      let shipmentWeightGrams = 0;
      let shipmentWeightComplete = true;
      let taxCalculationComplete = taxPolicy !== null;
      const items = lines.rows.map((line) => {
        const quantity = Number(line.quantity);
        const unitPriceMinor = line.unitPriceMinor === null ? null : Number(line.unitPriceMinor);
        const availableQuantity = Number(line.availableQuantity);
        if (line.weightGrams === null || !Number.isSafeInteger(Number(line.weightGrams)) || Number(line.weightGrams) <= 0) {
          shipmentWeightComplete = false;
          blockers.push({ code: 'PRODUCT_WEIGHT_MISSING', message: 'A cart item is missing a valid shipping weight', variantId: line.variantId });
        } else {
          const lineWeight = Number(line.weightGrams) * quantity;
          if (!Number.isSafeInteger(lineWeight) || !Number.isSafeInteger(shipmentWeightGrams + lineWeight)) {
            shipmentWeightComplete = false;
            blockers.push({ code: 'SHIPMENT_WEIGHT_OUT_OF_RANGE', message: 'Shipment weight exceeds the supported range', variantId: line.variantId });
          } else shipmentWeightGrams += lineWeight;
        }
        let lineSubtotalMinor: number | null = null;
        let gstBreakdown: ReturnType<typeof calculateGst> | null = null;
        if (line.variantStatus !== 'ACTIVE' || line.productStatus !== 'ACTIVE') {
          blockers.push({ code: 'PRODUCT_UNAVAILABLE', message: 'A cart item is no longer available', variantId: line.variantId });
        }
        if (unitPriceMinor === null || !Number.isSafeInteger(unitPriceMinor) || unitPriceMinor <= 0) {
          blockers.push({ code: 'PRICE_UNAVAILABLE', message: 'A current price is unavailable', variantId: line.variantId });
        } else {
          const lineSubtotal = unitPriceMinor * quantity;
          if (!Number.isSafeInteger(lineSubtotal) || !Number.isSafeInteger(subtotalMinor + lineSubtotal)) {
            blockers.push({ code: 'PRICE_OUT_OF_RANGE', message: 'A cart total exceeds the supported range', variantId: line.variantId });
          } else {
            lineSubtotalMinor = lineSubtotal;
            subtotalMinor += lineSubtotal;
            if (taxPolicy && line.gstRate !== null && shippingAddress) {
              gstBreakdown = calculateGst({ amountMinor: lineSubtotal, gstRate: line.gstRate,
                priceTaxMode: taxPolicy.price_tax_mode, intraState: shippingAddress.state_id === taxPolicy.seller_state_id });
              if (!Number.isSafeInteger(taxMinor + gstBreakdown.taxMinor)) {
                blockers.push({ code: 'TAX_OUT_OF_RANGE', message: 'Calculated tax exceeds the supported range', variantId: line.variantId });
                taxCalculationComplete = false;
              } else taxMinor += gstBreakdown.taxMinor;
            } else taxCalculationComplete = false;
          }
        }
        if (availableQuantity < quantity) blockers.push({ code: 'INSUFFICIENT_STOCK', message: 'One or more items do not have sufficient available stock', variantId: line.variantId });
        if (line.gstRate === null || line.taxCategoryCode === null) {
          blockers.push({ code: 'TAX_CATEGORY_UNCONFIGURED', message: 'A product is missing an active GST tax category', variantId: line.variantId });
          taxCalculationComplete = false;
        }
        return { variantId: line.variantId, sku: line.sku, productName: line.productName, variantName: line.variantName,
          quantity, unitPriceMinor, lineSubtotalMinor, availableQuantity,
          taxCategoryCode: line.taxCategoryCode, configuredGstRate: line.gstRate,
          taxableMinor: gstBreakdown?.taxableMinor ?? null, taxMinor: gstBreakdown?.taxMinor ?? null,
          cgstMinor: gstBreakdown?.cgstMinor ?? null, sgstMinor: gstBreakdown?.sgstMinor ?? null,
          igstMinor: gstBreakdown?.igstMinor ?? null, grossMinor: gstBreakdown?.grossMinor ?? null };
      });

      if (!taxPolicy) {
        taxCalculationComplete = false;
        blockers.push({ code: 'TAX_TREATMENT_NOT_CONFIGURED', message: 'Finance must activate an effective checkout tax policy before checkout can be priced' });
      }
      let amountBeforeShippingMinor: number | null = null;
      if (taxCalculationComplete) {
        const calculatedAmount = taxPolicy?.price_tax_mode === 'INCLUSIVE' ? subtotalMinor : subtotalMinor + taxMinor;
        if (!Number.isSafeInteger(calculatedAmount)) {
          blockers.push({ code: 'TOTAL_OUT_OF_RANGE', message: 'Checkout total exceeds the supported range' });
          taxCalculationComplete = false;
        } else amountBeforeShippingMinor = calculatedAmount;
      }

      return reply.send({ data: {
        currency: 'INR', subtotalMinor, taxMinor: taxCalculationComplete ? taxMinor : null,
        shipmentWeightGrams: shipmentWeightComplete ? shipmentWeightGrams : null,
        amountBeforeShippingMinor,
        taxPolicy: taxPolicy ? { code: taxPolicy.code, priceTaxMode: taxPolicy.price_tax_mode,
          sellerStateId: taxPolicy.seller_state_id, shippingTaxCategoryCode: taxPolicy.shipping_tax_category_code,
          shippingGstRate: taxPolicy.shipping_gst_rate } : null,
        items,
        addressSelection: { shippingAddressId: parsed.data.shippingAddressId, billingAddressId: parsed.data.billingAddressId ?? parsed.data.shippingAddressId },
        pricingStatus: 'PREVIEW_ONLY', canPlaceOrder: false, grandTotalMinor: null, blockers,
      } });
    } catch (error) {
      request.log.error({ err: error }, 'Checkout preflight failed');
      return reply.code(503).send({ error: { code: 'CHECKOUT_UNAVAILABLE', message: 'Could not validate checkout details' } });
    }
  });
};
