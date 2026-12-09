# Security, Privacy and Compliance Architecture

## Threat model
Protect customer PII, credentials, addresses, orders, payment references, staff access, pricing, inventory, refunds, campaign audiences and provider secrets. Threats include credential stuffing, OTP abuse, IDOR, privilege escalation, injection, XSS/CSRF, webhook spoof/replay, coupon abuse, stock races, insider misuse, ransomware and provider outage.

## Authentication
Customer login uses approved email/mobile/password/OTP methods. OTP is hashed, purpose-bound, one-use, short-lived, rate-limited and never logged. Password reset uses generic response, secure token/OTP, expiry, one-time use and session revocation. Staff/admin MFA mandatory. Secure HttpOnly/SameSite cookies, CSRF controls where relevant, session rotation and suspicious-login detection.

## Authorisation
RBAC plus scope by store/warehouse/module/record. Enforce server-side on every operation; deny by default. RLS on every client-exposed table. Never trust client role/customer ID. Separate customer, staff, service and migration DB roles. Test cross-customer and cross-store access.

## Data/application
TLS; encrypted DB volumes/backups; secret manager; PII minimisation; masked support views; signed URLs; no PII in logs/analytics; retention/deletion workflow. Payment card data stays with provider. Validate input, encode output, parameterise SQL, CSP, secure headers, dependency/secret scanning, upload controls, rate limits and safe errors.

## Transaction integrity
Server-calculated price/tax/discount; atomic stock reservation; immutable ledger; idempotent payment/webhooks; refund approval; campaign margin caps; audit sensitive changes; transactional outbox.

## Infrastructure
VPS private network, firewall, SSH hardening, patching, monitoring, encrypted offsite backups, no public DB/Redis. Redis ACL/private bind. PostgreSQL TLS, least privilege and pooling. Isolated environments.

## Audit/alerts
Audit role changes, login, exports, price/stock, campaign publish, refunds, provider config and sensitive customer access. Alert on login/OTP spikes, webhook failure, payment mismatch, stock anomalies, backup failure, high errors and suspicious refunds.

## Compliance workstream
Legal/accounting review for Indian privacy/data protection, consumer e-commerce, GST invoices, marketing consent, WhatsApp policy, SMS DLT, cookie/analytics and retention. Publish privacy, terms, shipping, returns and grievance/support information. This is engineering guidance, not legal advice.

## Release gate
No critical/high security defects; secrets scan clean; RLS/authz tests pass; privileged MFA; restore test; signed payment webhook test; threat model; SBOM/dependency inventory; approved permission matrix and incident contacts.
