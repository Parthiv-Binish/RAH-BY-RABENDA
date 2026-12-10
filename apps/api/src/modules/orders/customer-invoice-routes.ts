import type { FastifyPluginAsync } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { requireIdentity } from '../identity/oidc.js';

type Options = { database: Pool | null };

async function resolveCustomer(database: Pool, issuer: string, subject: string): Promise<string | null> {
  const result = await database.query<{ id: string }>(
    "SELECT id FROM public.app_users WHERE auth_issuer = $1 AND auth_subject = $2 AND user_type = 'CUSTOMER' AND status = 'ACTIVE' LIMIT 1",
    [issuer, subject],
  );
  return result.rows[0]?.id ?? null;
}

/** Exposes only issued, immutable tax invoices belonging to the authenticated customer. */
export const customerInvoiceRoutes: FastifyPluginAsync<Options> = async (app, { database }) => {
  app.addHook('preHandler', requireIdentity);

  app.get<{ Params: { orderId: string } }>('/:orderId/invoice', async (request, reply) => {
    if (!database || !request.identity) {
      return reply.code(503).send({ error: { code: 'INVOICE_UNAVAILABLE', message: 'Invoices are temporarily unavailable' } });
    }
    const orderId = z.string().uuid().safeParse(request.params.orderId);
    if (!orderId.success) {
      return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid order id' } });
    }
    const customerId = await resolveCustomer(database, request.identity.issuer, request.identity.subject);
    if (!customerId) {
      return reply.code(403).send({ error: { code: 'CUSTOMER_NOT_PROVISIONED', message: 'Customer account is not provisioned' } });
    }

    const invoiceResult = await database.query<{
      id: string; invoiceNumber: string; invoiceDate: string; seller: unknown; buyer: unknown;
      placeOfSupply: string | null; currency: string; taxableValueMinor: string;
      cgstMinor: string; sgstMinor: string; igstMinor: string; cessMinor: string;
      discountMinor: string; shippingMinor: string; totalMinor: string; issuedAt: Date;
    }>(
      `SELECT i.id, i.invoice_number AS "invoiceNumber", i.invoice_date AS "invoiceDate",
        i.seller_snapshot AS seller, i.buyer_snapshot AS buyer, i.place_of_supply AS "placeOfSupply",
        i.currency, i.taxable_value_minor::text AS "taxableValueMinor",
        i.cgst_minor::text AS "cgstMinor", i.sgst_minor::text AS "sgstMinor",
        i.igst_minor::text AS "igstMinor", i.cess_minor::text AS "cessMinor",
        i.discount_minor::text AS "discountMinor", i.shipping_minor::text AS "shippingMinor",
        i.total_minor::text AS "totalMinor", i.issued_at AS "issuedAt"
       FROM public.tax_invoices i
       JOIN public.orders o ON o.id = i.order_id
       WHERE i.order_id = $1 AND o.customer_id = $2 AND i.status = 'ISSUED'`,
      [orderId.data, customerId],
    );
    const invoice = invoiceResult.rows[0];
    if (!invoice) {
      // Do not distinguish an unissued invoice from an order owned by another customer.
      return reply.code(404).send({ error: { code: 'INVOICE_NOT_FOUND', message: 'Issued invoice not found' } });
    }

    const items = await database.query(
      `SELECT description_snapshot AS description, hsn_sac_snapshot AS "hsnSac",
        quantity, unit_price_minor::text AS "unitPriceMinor",
        taxable_value_minor::text AS "taxableValueMinor", gst_rate::text AS "gstRate",
        cgst_minor::text AS "cgstMinor", sgst_minor::text AS "sgstMinor",
        igst_minor::text AS "igstMinor", cess_minor::text AS "cessMinor",
        line_total_minor::text AS "lineTotalMinor"
       FROM public.tax_invoice_items WHERE invoice_id = $1 ORDER BY id`,
      [invoice.id],
    );
    return reply.send({ data: { ...invoice, items: items.rows } });
  });
};
