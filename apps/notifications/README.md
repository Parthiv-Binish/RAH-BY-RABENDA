# Private notification bridge

This internal-only service sends transactional email through Gmail SMTP and WhatsApp messages through the self-hosted `rmyndharis/OpenWA` multi-session REST API. It is not exposed through Caddy or a public host port.

## Gmail SMTP

Use a dedicated Gmail mailbox where possible, enable 2-Step Verification, and create a Google App Password. Store the 16-character App Password without display spaces only in the VPS environment file. Do not use the normal Google account password.

## OpenWA

The Compose service uses the published `ghcr.io/rmyndharis/openwa` image (pin a tested release tag or immutable digest before production). The API listens on port 2785; the only host binding is `127.0.0.1:2785`, so it is not public. Its persistent `/app/data` volume stores the linked session and API-key data. The Compose file maps `OPENWA_API_KEY` to OpenWA's `API_MASTER_KEY`, which seeds the first ADMIN key when the API-key table is empty. Use at least 32 random characters and keep the same value after first boot; changing it later does not rotate an already-seeded key.

The bridge uses `OPENWA_SESSION_NAME` as a stable friendly name. On first send it lists sessions, creates the named session if absent, starts it, and retains the returned session UUID in memory. It then sends text through `POST /api/sessions/{sessionId}/messages/send-text` with a WhatsApp JID such as `919876543210@c.us`. The bridge never assumes the session name is the API session UUID.

At bridge startup, a background bootstrapper looks up the configured session name, creates it if absent and starts it. Open the OpenWA dashboard using an SSH tunnel to the VPS loopback port 2785 (for example, forward local port 2785 to VPS port 2785), then scan the QR code under WhatsApp > Linked devices. Wait for `/api/health/ready` and the session to report ready. The bridge's own liveness endpoint only confirms that its process is running; it does not prove the WhatsApp account is paired.

OpenWA is unofficial WhatsApp Web automation. It may disconnect or be restricted by WhatsApp. The project documentation warns that starting a chat with a number that has never messaged the linked account may require a Restricted or Premium license; verify this before relying on outbound first-contact OTPs or order messages. Keep transactional email available as a separate channel and do not represent an accepted API send as a delivery/read receipt.
## Internal endpoints

- `GET /health/live`
- `GET /health/ready`
- `POST /v1/email/send` with `{to, subject, text}`
- `POST /v1/whatsapp/send` with `{to, text}`

All POST requests require `X-Notification-Token`. Recipients are validated, request bodies are size-limited, provider credentials are never returned, and response errors do not echo message contents or recipient PII.

The API sends an order-placed WhatsApp message after the order transaction commits and sends a transactional order email only when the verified OIDC access-token claim `email_verified: true` and a valid email claim are present. WhatsApp order messages are queued only for saved-address phone numbers that have completed the WhatsApp OTP verification. A failed notification is logged without changing the order result. Authenticated customers can request a five-minute WhatsApp OTP to verify a saved delivery-address phone number; codes are HMAC-protected at rest, single-use, limited to five attempts, one request per minute and five requests per address per day. This verifies a saved phone contact; it does not replace OIDC login MFA. Phone-verification OTP is WhatsApp-only: if OpenWA cannot accept the message, the challenge is invalidated and the customer must retry after the rate limit. Email is not a valid fallback for proving control of the phone number. For order notifications, the verified-email channel is queued independently and may still succeed when WhatsApp is unavailable.
