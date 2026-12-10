# VPS deployment runbook

This is a deployment package, not a live VPS provisioning action. It intentionally leaves payment-provider activation and production DNS/hosting ownership to the business.

## Architecture

- Caddy is the only public application ingress and obtains/renews TLS certificates automatically.
- The Next.js storefront is served on the private Docker network.
- The Fastify API is private to the Docker network; it is not published on a host port.
- Redis is self-hosted with append-only persistence and is used for API readiness/queue dependencies.
- Neon PostgreSQL remains the managed database. The pooled URL is used for app traffic; the direct URL is used only by the one-shot migration service.
- Razorpay routes remain disabled with `PAYMENTS_ENABLED=false`. No courier integration is included.

## VPS prerequisites

Use a supported 64-bit Linux VPS (Ubuntu 24.04 LTS recommended), with a static public IPv4 address, at least 2 vCPU and 4 GB RAM for a small initial deployment, and enough disk for container images, Redis persistence and logs. Increase resources after load testing. Install Docker Engine and the Docker Compose plugin from Docker's official repository. Do not expose the Docker daemon TCP socket.

Configure the host firewall to allow inbound TCP 80 and 443 (and UDP 443 for HTTP/3 if desired), plus SSH only from trusted administrator IPs. Do not open ports 3000, 4000 or 6379. Point the chosen DNS A record (and AAAA only if IPv6 is configured end-to-end) to the VPS address before starting Caddy.

## Secrets and environment

1. Clone the approved release branch into a stable path such as `/opt/rah-by-rabenda`.
2. Copy `.env.vps.example` to `.env.production`.
3. Set `DOMAIN` and `WEB_BASE_URL` to the real HTTPS storefront hostname.
4. Set `DATABASE_URL` to the Neon pooled connection string for API runtime and `DATABASE_URL_UNPOOLED` to the direct connection string for the one-shot migration/seed container. Both must use TLS. Use a least-privilege runtime role for `DATABASE_URL`; use a separate migration role for the direct URL. Compose passes the direct URL only to the migration container, not the API container.
5. Configure the OIDC issuer, JWKS URL and API audience. Configure the storefront OIDC client ID/secret and the exact callback URI `https://YOUR_DOMAIN/api/auth/callback` at the identity provider. If the provider offers hosted customer registration and recovery, set `AUTH_OIDC_SIGNUP_URL` and `AUTH_OIDC_RECOVERY_URL` to HTTPS pages on the exact same origin as `AUTH_OIDC_ISSUER`. Enable Google as an upstream social provider in the identity provider and use your own production OAuth credentials; this app uses the configured OIDC provider rather than accepting arbitrary Google tokens directly.
6. Generate `AUTH_SESSION_SECRET` with `openssl rand -base64 48`. Keep `.env.production` readable only by the deployment account (`chmod 600 .env.production`). Quote any secret containing a dollar sign in single quotes so Compose does not interpolate it.
7. Keep `PAYMENTS_ENABLED=false` for the initial payment-disabled deployment. When you are ready to integrate Razorpay, add test-mode `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET` together, then set `PAYMENTS_ENABLED=true` only in a controlled test environment. The API refuses partial credentials and will not mount payment routes without all three values. Complete create-order, signature, webhook replay, capture, failure, refund and reconciliation tests before switching to live credentials. Never use live keys for the first VPS verification. Do not set a shipping fee until the business has approved its shipping/tax policy.
8. If product media is required, configure the complete S3-compatible bucket credential set and public HTTPS delivery URL. Media storage is optional for the initial container boot.

Do not paste secrets into Git, build arguments, issue comments, CI logs or shell history. Rotate any credential that is accidentally exposed.

## First deployment

Run from the repository root. Compose reads `.env.production` for interpolation, then explicitly passes only each service's required variables into its container. The migration service alone receives the direct Neon URL; the API receives only the pooled URL; the storefront receives only its OIDC client settings; Caddy receives only `DOMAIN`.

```sh
cp .env.vps.example .env.production
chmod 600 .env.production
# Edit .env.production with real, approved values.
docker compose --env-file .env.production config --quiet
docker compose --env-file .env.production build
docker compose --env-file .env.production up -d
docker compose --env-file .env.production ps
docker compose --env-file .env.production logs --tail=200 migrate api storefront caddy
```

The migration service applies checksum-verified migrations and idempotent reference seeds before the API starts. A failed migration keeps the API from starting. Do not bypass this dependency or run migrations concurrently by hand. Compose also starts a private notification bridge and a private `rmyndharis/OpenWA` multi-session service; neither is exposed publicly through Caddy. The OpenWA port is bound to VPS loopback only for local administration.

Check `https://YOUR_DOMAIN/`. The API health endpoints are intentionally not public because the API is private. Check API readiness from inside the API container:

```sh
docker compose --env-file .env.production exec -T api node -e "fetch('http://127.0.0.1:4000/health/ready').then(async r=>{console.log(r.status,await r.text());process.exit(r.ok?0:1)}).catch(e=>{console.error(e);process.exit(1)})"
```

The API readiness endpoint requires both PostgreSQL and Redis. The storefront's account and staff flows additionally require a correctly configured OIDC provider. Verify customer and staff sign-in separately; the staff identity must have explicitly provisioned roles and permissions. For transactional order email, configure the API access token to include a valid `email` claim and boolean `email_verified: true`; the API deliberately skips email delivery when the provider does not assert verified email.

For Gmail SMTP, enable Google 2-Step Verification and create an App Password for a dedicated mailbox. Set `SMTP_USER`, `SMTP_PASSWORD` and `MAIL_FROM` in `.env.production`; do not use the normal Gmail password. This bridge handles storefront transactional mail (including order confirmations); configure the same Gmail SMTP credentials separately in the identity provider's own mail settings if its hosted signup, email verification or recovery pages send email. For OpenWA, Compose uses `ghcr.io/rmyndharis/openwa`, maps `OPENWA_API_KEY` to `API_MASTER_KEY` for first-admin-key seeding, and keeps the API/dashboard on VPS loopback port 2785 only. The notification bridge auto-creates and starts the session named by `OPENWA_SESSION_NAME`. Use an SSH tunnel to `127.0.0.1:2785`, open the OpenWA dashboard locally, and scan the QR code with WhatsApp > Linked devices. Keep the `openwa_sessions` volume: it contains sensitive linked-device credentials. Back up both `openwa_sessions` and `notification_data` with encryption and restricted access; never include them in public artifacts or ordinary application logs. Verify `/api/health/ready` and the session status through the OpenWA API before testing sends. The bridge's `/health/live` is only a process check, not proof the WhatsApp account is linked.

Customer phone verification is an authenticated saved-address flow, not a replacement for OIDC login MFA: request a code through `POST /api/customer/verification/phone/request` with an `addressId`, then verify through `POST /api/customer/verification/phone/verify` with the same `addressId` and six-digit code. The saved address phone must be E.164 (`+` and country code). Codes expire after five minutes, are single-use, are HMAC-protected at rest, and are limited to one request per minute and five per address per day. OpenWA may require a license to initiate a first-time chat with a recipient who has never messaged the linked account; test this before relying on first-contact OTP delivery.

## Scheduled workers

Install the sample schedule in `deploy/cron/rah-by-rabenda` after changing its working directory to the actual checkout path. It runs the transactional notification outbox worker every minute, reservation expiry every five minutes, product-media cleanup hourly, and idempotency retention daily. The outbox retries provider failures with backoff and uses stable idempotency keys so a worker restart does not blindly resend an already accepted message. Runtime images contain production dependencies only; maintenance scripts run from the compiled API output, not the TypeScript development runner. Monitor each log and alert on non-zero exits. Do not run multiple copies of the same worker schedule without confirming its locking/idempotency behavior.

## Updating a release

1. Review and pin the approved Git commit/tag.
2. Back up Neon and confirm the latest restore point before schema changes.
3. Pull the approved release and run `docker compose --env-file .env.production build`.
4. Run `docker compose --env-file .env.production up -d`; Compose waits for the migration job and health checks.
5. Verify `docker compose --env-file .env.production ps`, migration logs, API readiness, storefront pages, OIDC sign-in and a complete payment-disabled checkout preflight.
6. Keep the previous image/tag and documented rollback commit available. A database migration may not be reversible by simply rolling back application containers.

## Backups, monitoring and security

- Enable Neon PITR/backups and complete a restore rehearsal into a separate branch before go-live. A backup that has never been restored is not verified.
- Back up Redis persistence if the business relies on queued work; database records remain authoritative.
- Configure host disk/CPU/memory monitoring, container restart alerts, TLS expiry monitoring, API error-rate alerts and log rotation. Restrict SSH to trusted administrator IPs and keep the host/container runtime patched.
- Do not publish Postgres, Redis, API or storefront container ports directly. Only Caddy should bind public web ports.
- Keep secrets out of images, source control and logs. Rotate OIDC/database/S3 credentials using a documented change window.

## Rollback

- Revert to the previously approved application image/tag and restart the services.
- Inspect migration history before any database rollback. Prefer a forward-fix for additive migrations; restore a Neon backup only under an approved recovery plan because it can discard newer writes.
- Confirm API readiness, storefront access and OIDC login after rollback. Record the incident, affected release and recovery actions.

## Go-live gates

- VPS owner, static IP, DNS/domain, firewall and SSH access are confirmed.
- Production Neon pooled/direct roles are configured; migration has run successfully; PITR and a separate-branch restore rehearsal are evidenced.
- OIDC tenant/client, callback URLs, JWKS, API audience, customer/staff test accounts and server-side RBAC are verified.
- Approved shipping fees, GST/tax treatment, catalogue, inventory, media and customer support/returns policies are loaded.
- Security review, monitoring, backup/restore, load test, operational rehearsal and business UAT are signed off.
- `PAYMENTS_ENABLED=false` until Razorpay test-mode checkout, webhook, refund and reconciliation tests plus finance approval are complete.
