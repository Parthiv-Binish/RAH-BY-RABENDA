# Private notification bridge

This internal-only service sends transactional email through Gmail SMTP and WhatsApp messages through the self-hosted OpenWA Easy API. It is not exposed through Caddy or a public host port.

## Gmail SMTP

Use a dedicated Gmail mailbox where possible, enable 2-Step Verification, and create a Google App Password. Store the 16-character App Password without display spaces only in the VPS environment file. Do not use the normal Google account password.

## OpenWA

The Compose service uses the documented `openwa/wa-automate` Easy API image. `OPENWA_IMAGE` is configurable; after validating the exact release, pin it to an immutable digest for production rather than tracking `latest`. It persists the linked session under `./data/openwa`, requires `OPENWA_API_KEY`, and publishes its port only to loopback on the VPS for QR/session administration. The notification bridge reaches it over the private Compose network.

On first deployment, inspect the OpenWA container logs on the VPS and scan its QR code using WhatsApp > Linked devices. Wait until `/health` reports both `connected: true` and `session.ready: true`. The bridge health endpoint reports configuration only; it does not assert that the WhatsApp session is linked.

OpenWA is unofficial WhatsApp Web automation. It may disconnect or be restricted by WhatsApp. The OpenWA send guide also notes that starting a chat with a number that has never messaged the linked account may require a Restricted or Premium license; verify this requirement before relying on outbound first-contact OTPs or order messages. Keep transactional email available as a separate channel and do not represent an accepted API send as a delivery/read receipt. Budget roughly 700 MB–1 GB RAM for the WhatsApp session container.

## Internal endpoints

- `GET /health/live`
- `GET /health/ready`
- `POST /v1/email/send` with `{to, subject, text}`
- `POST /v1/whatsapp/send` with `{to, text}`

All POST requests require `X-Notification-Token`. Recipients are validated, request bodies are size-limited, provider credentials are never returned, and response errors do not echo message contents or recipient PII.

The API sends an order-placed WhatsApp message after the order transaction commits and sends a transactional order email only when the verified OIDC access-token claim `email_verified: true` and a valid email claim are present. WhatsApp order messages are queued only for saved-address phone numbers that have completed the WhatsApp OTP verification. A failed notification is logged without changing the order result. Authenticated customers can request a five-minute WhatsApp OTP to verify a saved delivery-address phone number; codes are HMAC-protected at rest, single-use, limited to five attempts, one request per minute and five requests per address per day. This verifies a saved phone contact; it does not replace OIDC login MFA. Phone-verification OTP is WhatsApp-only: if OpenWA cannot accept the message, the challenge is invalidated and the customer must retry after the rate limit. Email is not a valid fallback for proving control of the phone number. For order notifications, the verified-email channel is queued independently and may still succeed when WhatsApp is unavailable.
