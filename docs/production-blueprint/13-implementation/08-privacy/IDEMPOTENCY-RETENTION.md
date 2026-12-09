# Idempotency record retention

Checkout, payment, cancellation and return endpoints use a 24-hour idempotency window. Once the window expires, the same key may be claimed again; the claim helper also deletes that key's expired row on demand.

The staging Blueprint includes `rah-idempotency-retention-staging`, scheduled daily at 03:30 UTC. It removes up to 500 expired records per run in a short transaction using `FOR UPDATE SKIP LOCKED`, so concurrent requests and multiple worker instances do not block one another. The worker stores no extra copy of response data and emits only the deletion count.

The cleanup job requires the same PostgreSQL connection and SSL settings as the API. It is safe to rerun. If the backlog exceeds 500 records, the next daily run continues from the oldest remaining expired rows.

Retention is 24 hours by default. Do not shorten this window without reviewing provider webhook delays, customer retry behavior and support workflows. Idempotency records may contain the stored HTTP response body for the original operation; access remains restricted to the application database role.
