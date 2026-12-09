# Architecture, Technology Stack and Hosting

## Principles
Single seller; modular monolith first; API-first; background event processing; PostgreSQL system of record; Redis cache/queue support but not business truth; provider adapters; least privilege; observable operations. Avoid premature microservices.

## Proposed stack
| Layer | Technology | Responsibility |
|---|---|---|
| Storefront/PWA | Next.js + TypeScript on Vercel | SEO, responsive web, CDN |
| Admin/CRM/POS UI | Next.js + TypeScript on Vercel | Back-office interfaces |
| Shared packages | TypeScript workspace | UI, types, validation, contracts |
| Core API | Node.js TypeScript on Render initially | Domain logic, APIs, webhooks |
| Background workers | Render workers initially | Notifications, exports, jobs, reconciliation |
| Build/staging DB/Auth/Storage | Supabase | Managed staging services |
| Production DB | PostgreSQL on hardened VPS (requested target) | System of record |
| Production cache/queue | Redis on hardened VPS | Cache, rate limits, queue support |
| Payments | Razorpay adapter | Payment/refund/webhooks |
| WhatsApp | Provider adapter; OpenWA isolated | Messaging/support |
| Production assets | S3-compatible object storage proposed | Product media and private docs |
| CI/CD | GitHub Actions | Tests and controlled deployment |
| Observability | OpenTelemetry, structured logs, error tracking, uptime checks | Operations |

## Topology
Browser/PWA/POS -> Vercel frontend -> authenticated Render API -> domain modules -> PostgreSQL. API writes transactional outbox -> Redis-backed workers -> notifications, exports and scheduled jobs. Razorpay webhooks -> verified endpoint -> payment ledger. WhatsApp webhooks -> communication adapter -> CRM. Media -> object storage/CDN. In production, API endpoints change to VPS DB/Redis only after rehearsal.

## Responsibilities
Vercel: frontend deployments, previews, CDN/edge; not long-running queue consumers. Render: API, webhook processing, workers, scheduled jobs, health checks and graceful shutdown. Supabase: selected managed staging features. VPS: production PostgreSQL/Redis, private network, TLS, firewall, backups and monitoring. GitHub: source, PR reviews, CI and release tags.

## Supabase migration caveat
Supabase is more than a PostgreSQL URL. Auth, Storage, Realtime, Edge Functions, RLS helpers and client libraries may depend on managed services. Moving only the database can break these. Inventory every used feature and decide production identity/storage/realtime replacements or self-hosting.

## Consistency
Use DB transactions for orders/payments/reservations; transactional outbox for events. Redis is rebuildable. Critical state never exists only in Redis. Idempotency for checkout, webhook, refund, POS and jobs. API replicas stateless; connection pooling; bounded retries; dead-letter queues; graceful shutdown and circuit breakers.

## Environments
Local -> Dev -> Integration -> Staging/UAT -> Production. Isolate DB, Redis, credentials, storage and domains. Never copy raw production PII to lower environments. Feature flags are environment-scoped.
