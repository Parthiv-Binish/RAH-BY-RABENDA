# Integration Specifications

## Razorpay
Create payment order server-side from server-calculated amount/currency. Browser gets checkout-safe identifiers only. Verify checkout signature server-side. Verify webhook with raw body and webhook secret; persist event ID and enforce idempotency. Browser callback alone cannot mark paid. Support failure, timeout, refund, partial refund, dispute and settlement reconciliation. Separate test/live secrets. Never store PAN/CVV. Verify current Razorpay account, product, fees and requirements before launch.

## WhatsApp/OpenWA
Use provider adapter: sendTemplate, sendSessionMessage, receiveWebhook, getStatus, healthCheck. Store provider/account, phone mapping, template version, consent, provider message ID and delivery events. The current adapter targets `rmyndharis/OpenWA` (GHCR image `ghcr.io/rmyndharis/openwa`): resolve a named session through `GET /api/sessions`, create it with `POST /api/sessions`, start it with `POST /api/sessions/:sessionId/start`, then send through `POST /api/sessions/:sessionId/messages/send-text` using `X-API-Key` and a `chatId` JID. Keep its API/dashboard loopback-only and persist `/app/data`.
`rmyndharis/OpenWA` is WhatsApp Web automation, not equivalent to official WhatsApp Business Platform. It can be fragile and create account/policy risk. Isolate in a separate service/container with dedicated number, limited permissions, monitoring, re-auth runbook and kill switch. It must not be critical to checkout, OTP or order integrity. Production recommendation: official WhatsApp Business Platform or authorised BSP for critical messaging. Follow current opt-in/opt-out, template and conversation-window rules.

## OTP/identity
Use supported identity provider and official SMS/email provider. OTP is purpose-bound, hashed, short-lived, one-use, rate-limited and never logged. Generic recovery response. Verify India SMS DLT/template requirements before launch.

## PIN lookup
Import verified postal dataset; internal lookup API; optional provider refresh; source/last-verified date; multiple post offices per PIN; local cache fallback. Courier serviceability is separate.

## Courier
Adapter for serviceability, rates, shipment, label, tracking, pickup, cancellation, NDR and RTO. Verify/deduplicate webhooks. Choose after coverage, fees and SLA validation.

## Email/SMS/push
Provider adapters, templates, bounce/complaint handling, suppression and delivery logs. Separate transactional and marketing. Push token lifecycle and permission.

## Storage
Private buckets for invoices/sensitive docs; CDN only for approved product/banner assets. Signed URLs for private files. Validate file type/size, scan where appropriate, re-encode images and strip metadata.

## Webhooks
Verify signature/replay; persist before acknowledgement; deduplicate; enqueue; bounded retry; dead-letter; audited replay. Provider outages must not corrupt transactions.
