import { randomBytes } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { calculateGst } from '../checkout-pricing/gst.js';
import { hashIdempotencyRequest } from './idempotency.js';
import { claimIdempotency, completeIdempotency, IdempotencyConflictError } from './idempotency.js';
import { calculateOrderTotals, createOrderFromValidatedCheckout, type OrderLineInput } from '../orders/create-order.js';
import { InsufficientStockError } from '../inventory/reservations.js';
import { requireIdentity } from '../identity/oidc.js';
import { paymentProviderBlocker } from './payment-gate.js';

type Options = { database: Pool | null; paymentsEnabled: boolean };
const placeOrderSchema = z.strictObject({
  shippingAddressId: z.string().uuid(),
  billingAddressId: z.string().uuid().optional(),
  shippingQuoteId: z.string().uuid(),
  customerNote: z.string().trim().max(500).optional(),
});

class PlaceOrderError extends Error {
  constructor(public readonly status: number, public readonly code: string, message: string) {
    super(message); this.name = 'PlaceOrderError';
  }
}

async function resolveCustomer(database: Pool, issuer: string, subject: string): Promise<string | null> {
  const result = await database.query<{ id: string }>(
    "SELECT id FROM public.app_users WHERE auth_issuer = $1 AND auth_subject = $2 AND user_type = 'CUSTOMER' AND status = 'ACTIVE' LIMIT 1",
    [issuer, subject],
  );
  return result.rows[0]?.id ?? null;
}

export const placeOrderRoutes: FastifyPluginAsync<Options> = async (app, { database, paymentsEnabled }) => {
  app.addHook('preHandler', requireIdentity);

  app.post('/place-order', async (request, reply) => {
    const paymentBlocker = paymentProviderBlocker(paymentsEnabled);
    if (paymentBlocker) return reply.code(paymentBlocker.status).send({ error: { code: paymentBlocker.code, message: paymentBlocker.message } });
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'CHECKOUT_UNAVAILABLE', message: 'Checkout is temporarily unavailable' } });
    const parsed = placeOrderSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid order request' } });
    const idempotencyHeader = request.headers['idempotency-key'];
    const idempotencyKey = Array.isArray(idempotencyHeader) ? idempotencyHeader[0] : idempotencyHeader;
    if (!idempotencyKey || !/^[A-Za-z0-9._:-]{8,128}$/.test(idempotencyKey)) {
      return reply.code(400).send({ error: { code: 'IDEMPOTENCY_KEY_REQUIRED', message: 'A valid Idempotency-Key header is required' } });
    }
    const customerId = await resolveCustomer(database, request.identity.issuer, request.identity.subject);
    if (!customerId) return reply.code(403).send({ error: { code: 'CUSTOMER_NOT_PROVISIONED', message: 'Customer account is not provisioned' } });

    const client = await database.connect();
    try {
      await client.query('BEGIN');
      const idempotency = await claimIdempotency(client, `checkout:place-order:${customerId}`, idempotencyKey, parsed.data);
      if (idempotency.replay) {
        await client.query('COMMIT');
        return reply.code(idempotency.status).send(idempotency.body);
      }

      const cartResult = await client.query<{ id: string }>(
        "SELECT id FROM public.carts WHERE customer_id = $1 AND status = 'ACTIVE' AND expires_at > now() FOR UPDATE",
        [customerId],
      );
      const cart = cartResult.rows[0];
      if (!cart) throw new PlaceOrderError(422, 'CART_EMPTY', 'Your cart is empty or has expired');

      const addressIds = [...new Set([parsed.data.shippingAddressId, parsed.data.billingAddressId ?? parsed.data.shippingAddressId])];
      const addresses = await client.query<{
        id: string; stateId: string; postalCode: string; phoneVerifiedAt: Date | null; snapshot: Record<string, unknown>;
      }>(
        `SELECT a.id, s.id AS "stateId", pc.code AS "postalCode", a.phone_verified_at AS "phoneVerifiedAt",
          jsonb_build_object(
            'recipientName', a.recipient_name, 'phone', a.phone,
            'line1', a.line1, 'line2', a.line2, 'landmark', a.landmark,
            'postalCode', pc.code, 'postOffice', po.name, 'city', COALESCE(ci.name, d.name),
            'district', d.name, 'state', s.name, 'country', c.name
          ) AS snapshot
         FROM public.customer_addresses a
         JOIN public.post_offices po ON po.id = a.post_office_id
         JOIN public.postal_codes pc ON pc.id = po.postal_code_id
         JOIN public.districts d ON d.id = po.district_id
         JOIN public.states s ON s.id = d.state_id
         JOIN public.countries c ON c.id = s.country_id
         LEFT JOIN public.cities ci ON ci.id = po.city_id
         WHERE a.customer_id = $1 AND a.status = 'ACTIVE' AND a.id = ANY($2::uuid[])
         FOR SHARE OF a`,
        [customerId, addressIds],
      );
      if (addresses.rows.length !== addressIds.length) throw new PlaceOrderError(422, 'CHECKOUT_ADDRESS_INVALID', 'Select active saved shipping and billing addresses');
      const shippingAddress = addresses.rows.find((address) => address.id === parsed.data.shippingAddressId);
      const billingAddress = addresses.rows.find((address) => address.id === (parsed.data.billingAddressId ?? parsed.data.shippingAddressId));
      if (!shippingAddress || !billingAddress) throw new PlaceOrderError(422, 'CHECKOUT_ADDRESS_INVALID', 'Saved address could not be resolved');

      const quoteResult = await client.query<{
        id: string; cart_id: string; warehouse_id: string; pickup_postal_code: string; delivery_postal_code: string;
        weight_grams: number; declared_value_minor: string; shipping_minor: string;
        shipping_tax_minor: string; shipping_tax_inclusive: boolean; shipping_tax_category_id: string;
        gst_rate: string; taxable_minor: string; cgst_minor: string; sgst_minor: string; igst_minor: string;
        expires_at: Date; status: string; pricing_policy_id: string | null;
        price_tax_mode: 'INCLUSIVE' | 'EXCLUSIVE' | null; shipping_tax_mode: 'INCLUSIVE' | 'EXCLUSIVE' | null; cart_snapshot_hash: string;
      }>(
        `SELECT * FROM public.checkout_shipping_quotes
         WHERE id = $1 AND customer_id = $2 FOR UPDATE`,
        [parsed.data.shippingQuoteId, customerId],
      );
      const quote = quoteResult.rows[0];
      if (!quote || quote.status !== 'ACTIVE' || new Date(quote.expires_at).getTime() <= Date.now()
        || quote.cart_id !== cart.id || quote.delivery_postal_code.trim() !== shippingAddress.postalCode
        || !quote.pricing_policy_id || !quote.price_tax_mode || !quote.shipping_tax_mode) {
        throw new PlaceOrderError(422, 'SHIPPING_QUOTE_INVALID', 'Shipping quote is expired, already used, or does not match this cart/address');
      }

      const policyResult = await client.query<{
        seller_state_id: string; price_tax_mode: 'INCLUSIVE' | 'EXCLUSIVE';
        shipping_tax_mode: 'INCLUSIVE' | 'EXCLUSIVE'; shipping_tax_category_id: string; shipping_gst_rate: string;
      }>(
        `SELECT p.seller_state_id, p.price_tax_mode, p.shipping_tax_mode,
          p.shipping_tax_category_id, tc.gst_rate::text AS shipping_gst_rate
         FROM public.checkout_pricing_policies p
         JOIN public.tax_categories tc ON tc.id = p.shipping_tax_category_id AND tc.active = true
         WHERE p.id = $1 AND p.status = 'ACTIVE' AND p.effective_from <= CURRENT_DATE
           AND (p.effective_to IS NULL OR p.effective_to >= CURRENT_DATE)
           AND tc.gst_rate IS NOT NULL
           AND (tc.effective_from IS NULL OR tc.effective_from <= CURRENT_DATE)
           AND (tc.effective_to IS NULL OR tc.effective_to >= CURRENT_DATE)`,
        [quote.pricing_policy_id],
      );
      const policy = policyResult.rows[0];
      if (!policy || policy.price_tax_mode !== quote.price_tax_mode || policy.shipping_tax_mode !== quote.shipping_tax_mode
        || policy.shipping_tax_category_id !== quote.shipping_tax_category_id || policy.shipping_gst_rate !== quote.gst_rate
        || quote.shipping_tax_inclusive !== (quote.shipping_tax_mode === 'INCLUSIVE')) {
        throw new PlaceOrderError(422, 'CHECKOUT_POLICY_CHANGED', 'Checkout tax policy changed; request a fresh shipping quote');
      }

      const warehouse = await client.query<{ pickupPostalCode: string }>(
        `SELECT pc.code AS "pickupPostalCode" FROM public.warehouses w
         JOIN public.warehouse_shipping_profiles wsp ON wsp.warehouse_id = w.id AND wsp.active = true
         JOIN public.post_offices po ON po.id = wsp.pickup_post_office_id AND po.active = true
         JOIN public.postal_codes pc ON pc.id = po.postal_code_id AND pc.active = true
         WHERE w.id = $1 AND w.active = true`,
        [quote.warehouse_id],
      );
      if (!warehouse.rows[0] || warehouse.rows[0].pickupPostalCode !== quote.pickup_postal_code.trim()) {
        throw new PlaceOrderError(422, 'WAREHOUSE_UNAVAILABLE', 'Dispatch warehouse pickup location changed; request a fresh shipping quote');
      }

      const lineResult = await client.query<{
        productId: string | null; variantId: string; sku: string | null; productName: string | null;
        variantName: string | null; variantStatus: string | null; productStatus: string | null;
        quantity: number; weightGrams: number | null; unitPriceMinor: string | null; gstRate: string | null; taxCategoryCode: string | null;
      }>(
        `SELECT p.id AS "productId", ci.variant_id AS "variantId", pv.sku, p.name AS "productName",
          pv.variant_name AS "variantName", pv.status AS "variantStatus", p.status AS "productStatus",
          ci.quantity, pv.weight_g AS "weightGrams",
          (SELECT pp.amount_minor FROM public.product_prices pp WHERE pp.variant_id = pv.id AND pp.approved_at IS NOT NULL AND pp.approved_at IS NOT NULL
           AND pp.effective_from <= now() AND (pp.effective_to IS NULL OR pp.effective_to > now())
           ORDER BY pp.effective_from DESC LIMIT 1)::text AS "unitPriceMinor",
          tc.gst_rate::text AS "gstRate", tc.code AS "taxCategoryCode"
         FROM public.cart_items ci
         LEFT JOIN public.product_variants pv ON pv.id = ci.variant_id
         LEFT JOIN public.products p ON p.id = pv.product_id
         LEFT JOIN public.tax_categories tc ON tc.id = p.tax_category_id AND tc.active = true
           AND (tc.effective_from IS NULL OR tc.effective_from <= CURRENT_DATE)
           AND (tc.effective_to IS NULL OR tc.effective_to >= CURRENT_DATE)
         WHERE ci.cart_id = $1 ORDER BY ci.variant_id`,
        [cart.id],
      );
      if (lineResult.rows.length === 0) throw new PlaceOrderError(422, 'CART_EMPTY', 'Your cart has no items');

      const orderItems: OrderLineInput[] = [];
      const reservations: { variantId: string; warehouseId: string; quantity: number }[] = [];
      let declaredValueMinor = 0;
      let totalWeightGrams = 0;
      for (const line of lineResult.rows) {
        if (!line.productId || line.variantStatus !== 'ACTIVE' || line.productStatus !== 'ACTIVE'
          || !line.sku || !line.productName || !line.unitPriceMinor || !line.gstRate || !line.taxCategoryCode
          || line.weightGrams === null) {
          throw new PlaceOrderError(422, 'CART_ITEM_UNAVAILABLE', 'A cart item is no longer available or is missing price, tax or weight data');
        }
        const unitPriceMinor = Number(line.unitPriceMinor);
        const lineAmount = unitPriceMinor * Number(line.quantity);
        if (!Number.isSafeInteger(unitPriceMinor) || unitPriceMinor <= 0 || !Number.isSafeInteger(lineAmount)) {
          throw new PlaceOrderError(422, 'PRICE_OUT_OF_RANGE', 'A cart item price is outside the supported range');
        }
        const tax = calculateGst({
          amountMinor: lineAmount, gstRate: line.gstRate, priceTaxMode: policy.price_tax_mode,
          intraState: shippingAddress.stateId === policy.seller_state_id,
        });
        declaredValueMinor += tax.grossMinor;
        totalWeightGrams += line.weightGrams * Number(line.quantity);
        if (!Number.isSafeInteger(declaredValueMinor) || !Number.isSafeInteger(totalWeightGrams)) {
          throw new PlaceOrderError(422, 'CHECKOUT_TOTAL_OUT_OF_RANGE', 'Cart totals or shipment weight exceed the supported range');
        }
        orderItems.push({
          productId: line.productId, variantId: line.variantId, sku: line.sku, productName: line.productName,
          variantSnapshot: { variantName: line.variantName, weightGrams: line.weightGrams, taxCategoryCode: line.taxCategoryCode,
            gstRate: line.gstRate, priceTaxMode: policy.price_tax_mode, taxableMinor: tax.taxableMinor,
            taxMinor: tax.taxMinor, cgstMinor: tax.cgstMinor, sgstMinor: tax.sgstMinor, igstMinor: tax.igstMinor },
          quantity: Number(line.quantity), unitPriceMinor, discountMinor: 0, taxMinor: tax.taxMinor,
        });
        reservations.push({ variantId: line.variantId, warehouseId: quote.warehouse_id, quantity: Number(line.quantity) });
      }
      const cartSnapshotHash = hashIdempotencyRequest(lineResult.rows.map((line) => ({
        variantId: line.variantId, quantity: line.quantity, unitPriceMinor: line.unitPriceMinor, gstRate: line.gstRate,
      })));
      if (cartSnapshotHash !== quote.cart_snapshot_hash || declaredValueMinor !== Number(quote.declared_value_minor) || totalWeightGrams !== quote.weight_grams) {
        throw new PlaceOrderError(409, 'CHECKOUT_CHANGED', 'Cart price or shipment weight changed; refresh checkout and shipping quote');
      }

      const shippingTax = calculateGst({
        amountMinor: Number(quote.shipping_minor), gstRate: quote.gst_rate,
        priceTaxMode: quote.shipping_tax_mode, intraState: shippingAddress.stateId === policy.seller_state_id,
      });
      if (shippingTax.taxMinor !== Number(quote.shipping_tax_minor)
        || shippingTax.taxableMinor !== Number(quote.taxable_minor)
        || shippingTax.cgstMinor !== Number(quote.cgst_minor)
        || shippingTax.sgstMinor !== Number(quote.sgst_minor)
        || shippingTax.igstMinor !== Number(quote.igst_minor)) {
        throw new PlaceOrderError(409, 'SHIPPING_TAX_CHANGED', 'Shipping tax calculation changed; request a fresh quote');
      }

      const totals = calculateOrderTotals(
        orderItems, Number(quote.shipping_minor), policy.price_tax_mode,
        shippingTax.taxMinor, policy.shipping_tax_mode,
      );
      const orderNumber = `RAH${new Date().toISOString().slice(0, 10).replace(/-/g, '')}${randomBytes(4).toString('hex').toUpperCase()}`;
      const created = await createOrderFromValidatedCheckout(client, {
        customerId, cartId: cart.id, orderNumber, idempotencyKey: `${customerId}:${idempotencyKey}`,
        customerNote: parsed.data.customerNote ?? null, items: orderItems, totals,
        priceTaxMode: policy.price_tax_mode, shippingTaxMode: policy.shipping_tax_mode,
        shippingAddressSnapshot: shippingAddress.snapshot, billingAddressSnapshot: billingAddress.snapshot,
        reservations, reservationExpiresAt: new Date(Date.now() + 15 * 60 * 1000),
      });
      const usedQuote = await client.query(
        `UPDATE public.checkout_shipping_quotes SET status = 'USED', order_id = $1
         WHERE id = $2 AND status = 'ACTIVE' AND expires_at > now() RETURNING id`,
        [created.id, quote.id],
      );
      if (!usedQuote.rows[0]) throw new PlaceOrderError(409, 'SHIPPING_QUOTE_ALREADY_USED', 'Shipping quote was already used');
      const responseBody = { data: { id: created.id, orderNumber: created.orderNumber, totals, paymentStatus: 'PENDING', orderStatus: 'PLACED' } };
      if (request.identity.emailVerified && request.identity.email) {
        await client.query(
          "INSERT INTO public.notification_outbox (channel, recipient, template_code, payload, idempotency_key) VALUES ('EMAIL',$1,'ORDER_PLACED',$2::jsonb,$3)",
          [request.identity.email, JSON.stringify({ orderNumber: created.orderNumber, amountMinor: totals.grandTotalMinor }), 'order-email-' + created.orderNumber],
        );
      }
      const savedPhone = typeof shippingAddress.snapshot.phone === 'string' ? shippingAddress.snapshot.phone.trim() : '';
      const recipientPhone = savedPhone.startsWith('+') ? savedPhone : /^[6-9][0-9]{9}$/.test(savedPhone) ? '+91' + savedPhone : '';
      if (shippingAddress.phoneVerifiedAt && /^\+[1-9][0-9]{7,14}$/.test(recipientPhone)) {
        await client.query(
          "INSERT INTO public.notification_outbox (channel, recipient, template_code, payload, idempotency_key) VALUES ('WHATSAPP',$1,'ORDER_PLACED',$2::jsonb,$3)",
          [recipientPhone, JSON.stringify({ orderNumber: created.orderNumber, amountMinor: totals.grandTotalMinor }), 'order-placed-' + created.orderNumber],
        );
      }
      await completeIdempotency(client, idempotency.recordId, 201, responseBody);
      await client.query('COMMIT');
      return reply.code(201).send(responseBody);
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      if (error instanceof PlaceOrderError) return reply.code(error.status).send({ error: { code: error.code, message: error.message } });
      if (error instanceof IdempotencyConflictError) return reply.code(409).send({ error: { code: 'IDEMPOTENCY_CONFLICT', message: error.message } });
      if (error instanceof InsufficientStockError) return reply.code(409).send({ error: { code: 'STOCK_CHANGED', message: 'Stock changed during checkout; refresh your cart and try again' } });
      if ((error as { code?: string }).code === '23505') return reply.code(409).send({ error: { code: 'ORDER_CONFLICT', message: 'An order with this request key or order number already exists' } });
      request.log.error({ err: error }, 'Order placement failed');
      return reply.code(500).send({ error: { code: 'ORDER_CREATE_FAILED', message: 'Could not place order' } });
    } finally { client.release(); }
  });
};
