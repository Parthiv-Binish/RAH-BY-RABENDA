# API and Event Contracts

## Conventions
Versioned REST JSON API under /api/v1. OpenAPI is contract source. Validate all input server-side. Standard error includes code, message, field errors and correlation ID. Never expose stack traces/secrets. Cursor pagination and allow-listed filters/sorts. Idempotency for order, payment, refund, POS and webhook operations.

## Endpoint groups
Identity: register, login, OTP request/verify, password forgot/reset, logout, account profile.
Customer/geography: customer address CRUD, PIN lookup, shipping serviceability.
Catalogue: categories, products, search, collections.
Cart/checkout: cart CRUD, quote, order create, order detail.
Payments: Razorpay create, webhook, refund request/approval.
Admin: products, categories, attributes, master data, inventory, suppliers, purchase orders, campaigns, banners, staff.
POS: session open/close, product lookup, sale, return.
CRM: customer 360, segments, campaigns, communications, WhatsApp webhook.

## Domain events
CustomerRegistered, CustomerVerified, AddressValidated, CartAbandoned, OrderPlaced, StockReserved, PaymentCaptured, PaymentFailed, OrderConfirmed, OrderPacked, ShipmentDispatched, OrderDelivered, ReturnRequested, ReturnReceived, RefundProcessed, InventoryAdjusted, PurchaseOrderReceived, ProductionBatchAccepted, CampaignScheduled, CampaignActivated, CampaignPaused, BannerPublished, MessageDeliveryUpdated.

## Event envelope
event_id, event_type, schema_version, occurred_at UTC, aggregate_type/id, correlation_id, causation_id and payload. Use transactional outbox; consumers store processed IDs. Version schemas and tolerate optional fields.

## Webhooks
Verify signature against raw body, timestamp/replay protection, deduplicate provider IDs, persist before acknowledgement, enqueue, bounded retry and dead-letter. Audited replay remains idempotent.

## Security
Customer identity comes from verified session, never client-supplied customer ID. Admin endpoints require permission and scope. Webhooks use provider signature and secret controls. Rate-limit OTP, login, coupon and search abuse.
