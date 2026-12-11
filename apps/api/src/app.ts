import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import { config } from './config.js';
import { createDatabasePool } from './infrastructure/database/pool.js';
import { createRedisClient } from './infrastructure/redis/client.js';
import { createRateLimitHook } from './infrastructure/security/rate-limit.js';
import { masterDataRoutes } from './modules/master-data/routes.js';
import { catalogueRoutes } from './modules/catalogue/routes.js';
import { adminCatalogueRoutes } from './modules/admin-catalogue/routes.js';
import { productMediaAdminRoutes } from './modules/admin-catalogue/media-routes.js';
import { cartRoutes } from './modules/cart/routes.js';
import { customerAddressRoutes } from './modules/customer-addresses/routes.js';
import { checkoutRoutes } from './modules/checkout/routes.js';
import { cookieConsentRoutes } from './modules/privacy/cookie-consent.js';
import { customerConsentRoutes } from './modules/privacy/customer-consent.js';
import { privacyRequestRoutes } from './modules/privacy/requests.js';
import { privacyAdminRoutes } from './modules/privacy/admin-routes.js';
import { razorpayWebhookRoutes } from './modules/payments/razorpay-webhook.js';
import { checkoutPricingPolicyRoutes } from './modules/checkout-pricing/routes.js';
import { warehouseShippingProfileRoutes } from './modules/shipping/warehouse-profile-routes.js';
import { shippingQuoteRoutes } from './modules/shipping/quote-routes.js';
import { placeOrderRoutes } from './modules/checkout/place-order-routes.js';
import { razorpayCheckoutRoutes } from './modules/payments/razorpay-checkout-routes.js';
import { customerOrderRoutes } from './modules/orders/customer-routes.js';
import { customerInvoiceRoutes } from './modules/orders/customer-invoice-routes.js';
import { cancellationAdminRoutes } from './modules/orders/cancellation-admin-routes.js';
import { refundAdminRoutes } from './modules/payments/refund-admin-routes.js';
import { returnAdminRoutes } from './modules/orders/return-admin-routes.js';
import { shipmentAdminRoutes } from './modules/shipping/shipment-admin-routes.js';
import { adminOrderRoutes } from './modules/orders/admin-routes.js';
import { customerSupportRoutes } from './modules/support/customer-routes.js';
import { supportAdminRoutes } from './modules/support/admin-routes.js';
import { inventoryAdminRoutes } from './modules/inventory/admin-routes.js';
import { operationsAdminRoutes } from './modules/inventory/operations-routes.js';
import { auditAdminRoutes } from './modules/audit/admin-routes.js';
import { marketingAdminRoutes } from './modules/marketing/admin-routes.js';
import { posAdminRoutes } from './modules/pos/admin-routes.js';
import { financeAdminRoutes } from './modules/finance/admin-routes.js';
import { crmAdminRoutes } from './modules/crm/admin-routes.js';
import { staffAdminRoutes } from './modules/staff/admin-routes.js';
import { contentAdminRoutes, publicContentRoutes } from './modules/content/admin-routes.js';
import { reportingRoutes } from './modules/reports/admin-routes.js';
import { supplierAdminRoutes } from './modules/suppliers/admin-routes.js';
import { customerPhoneVerificationRoutes } from './modules/identity/phone-verification-routes.js';

export async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({
    logger: {
      level: config.LOG_LEVEL,
      redact: { paths: ['req.headers.authorization','req.headers.cookie','res.headers.set-cookie'], censor: '[REDACTED]' },
    },
    // The API is private to the Compose network; Caddy is its sole trusted reverse proxy.
    trustProxy: '172.16.0.0/12',
    bodyLimit: 1_048_576,
  });
  const database = createDatabasePool();
  const redis = createRedisClient();
  await app.register(helmet, { contentSecurityPolicy: false, hsts: config.NODE_ENV === 'production' ? { maxAge: 31_536_000, includeSubDomains: true } : false });
  await app.register(cors, { origin: config.WEB_BASE_URL, credentials: true, methods: ['GET','POST','PUT','PATCH','DELETE','OPTIONS'] });
  app.decorateRequest('identity', null);
  redis?.on('error', (error) => app.log.warn({ err: error }, 'Redis connection error'));
  if (redis) {
    try { await redis.connect(); }
    catch (error) { app.log.warn({ err: error }, 'Redis initial connection failed; readiness will remain blocked'); }
  }
  app.addHook('preHandler', createRateLimitHook(redis, config.NODE_ENV === 'production'));
  app.addHook('onClose', async () => {
    await database?.end();
    if (redis?.isOpen) await redis.quit();
  });
  await app.register(masterDataRoutes, { prefix: '/api/v1/master', database });
  await app.register(catalogueRoutes, { prefix: '/api/v1/catalogue', database });
  await app.register(adminCatalogueRoutes, { prefix: '/api/v1/admin/catalogue', database });
  await app.register(productMediaAdminRoutes, { prefix: '/api/v1/admin/catalogue', database });
  await app.register(cartRoutes, { prefix: '/api/v1/cart', database });
  await app.register(customerAddressRoutes, { prefix: '/api/v1/customer/addresses', database });
  await app.register(customerPhoneVerificationRoutes, { prefix: '/api/v1/customer/verification', database });
  await app.register(checkoutRoutes, { prefix: '/api/v1/checkout', database, paymentsEnabled: config.PAYMENTS_ENABLED });
  // Payment endpoints are not mounted until the business deliberately enables and configures a provider.
  if (config.PAYMENTS_ENABLED) {
    await app.register(razorpayWebhookRoutes, { prefix: '/api/v1/payments/razorpay', database });
    await app.register(razorpayCheckoutRoutes, { prefix: '/api/v1/payments/razorpay', database });
  }
  await app.register(customerOrderRoutes, { prefix: '/api/v1/orders', database });
  await app.register(customerInvoiceRoutes, { prefix: '/api/v1/orders', database });
  await app.register(customerSupportRoutes, { prefix: '/api/v1/customer/support', database });
  await app.register(supportAdminRoutes, { prefix: '/api/v1/admin/support', database });
  await app.register(cancellationAdminRoutes, { prefix: '/api/v1/admin/orders', database });
  if (config.PAYMENTS_ENABLED) {
    await app.register(refundAdminRoutes, { prefix: '/api/v1/admin/refunds', database });
  }
  await app.register(returnAdminRoutes, { prefix: '/api/v1/admin/returns', database });
  await app.register(shipmentAdminRoutes, { prefix: '/api/v1/admin/shipments', database });
  await app.register(inventoryAdminRoutes, { prefix: '/api/v1/admin/inventory', database });
  await app.register(operationsAdminRoutes, { prefix: '/api/v1/admin/operations', database });
  await app.register(adminOrderRoutes, { prefix: '/api/v1/admin/orders', database });
  await app.register(checkoutPricingPolicyRoutes, { prefix: '/api/v1/admin/checkout-pricing', database });
  await app.register(warehouseShippingProfileRoutes, { prefix: '/api/v1/admin/warehouses', database });
  await app.register(shippingQuoteRoutes, { prefix: '/api/v1/checkout/shipping', database });
  await app.register(placeOrderRoutes, { prefix: '/api/v1/checkout', database, paymentsEnabled: config.PAYMENTS_ENABLED });
  await app.register(cookieConsentRoutes, { prefix: '/api/v1/privacy/cookie-consent', database });
  await app.register(customerConsentRoutes, { prefix: '/api/v1/customer/consent', database });
  await app.register(privacyRequestRoutes, { prefix: '/api/v1/privacy/requests', database });
  await app.register(privacyAdminRoutes, { prefix: '/api/v1/admin/privacy', database });
  await app.register(auditAdminRoutes, { prefix: '/api/v1/admin/audit', database });
  await app.register(marketingAdminRoutes, { prefix: '/api/v1/admin/marketing', database });
  await app.register(crmAdminRoutes, { prefix: '/api/v1/admin/crm', database });
  await app.register(staffAdminRoutes, { prefix: '/api/v1/admin/staff', database });
  await app.register(contentAdminRoutes, { prefix: '/api/v1/admin/content', database });
  await app.register(publicContentRoutes, { prefix: '/api/v1/content', database });
  await app.register(reportingRoutes, { prefix: '/api/v1/admin/reports', database });
  await app.register(supplierAdminRoutes, { prefix: '/api/v1/admin/suppliers', database });
  await app.register(posAdminRoutes, { prefix: '/api/v1/admin/pos', database });
  await app.register(financeAdminRoutes, { prefix: '/api/v1/admin/finance', database });

  app.get('/health/live', async () => ({ status: 'ok', service: 'rah-api', timestamp: new Date().toISOString() }));
  app.get('/health/ready', async (_request, reply) => {
    let databaseStatus = 'not-configured';
    if (database) {
      try { await database.query('SELECT 1'); databaseStatus = 'ok'; }
      catch (error) { app.log.warn({ err: error }, 'Database readiness check failed'); databaseStatus = 'unavailable'; }
    }
    let queueStatus = 'not-configured';
    if (redis) {
      try { await redis.ping(); queueStatus = 'ok'; }
      catch (error) { app.log.warn({ err: error }, 'Redis readiness check failed'); queueStatus = 'unavailable'; }
    }
    const ready = databaseStatus === 'ok' && queueStatus === 'ok';
    return reply.code(ready ? 200 : 503).send({ status: ready ? 'ready' : 'not_ready', dependencies: { database: databaseStatus, queue: queueStatus } });
  });
  app.setNotFoundHandler(async (_request, reply) => reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'Route not found' } }));
  app.setErrorHandler(async (error, request, reply) => {
    request.log.error({ err: error }, 'Unhandled request error');
    const errorStatus = typeof error === 'object' && error !== null && 'statusCode' in error ? error.statusCode : undefined;
    const statusCode = typeof errorStatus === 'number' && errorStatus >= 400 ? errorStatus : 500;
    const message = error instanceof Error ? error.message : 'An unexpected error occurred';
    return reply.code(statusCode).send({ error: { code: statusCode >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR', message: statusCode >= 500 ? 'An unexpected error occurred' : message } });
  });
  return app;
}
