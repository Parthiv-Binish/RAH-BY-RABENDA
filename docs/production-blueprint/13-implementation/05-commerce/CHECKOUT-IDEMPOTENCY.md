# Checkout idempotency

The checkout idempotency helper uses `public.idempotency_records` and PostgreSQL transaction-scoped advisory locks.

- Scope is bound to the customer/workflow; keys must be 8–128 safe characters.
- Request bodies are hashed using deterministic object-key ordering.
- Reusing a key with different request content is rejected.
- Replaying a completed request returns the stored status/body.
- Expired records can be replaced.
- Claims and completion must run inside the same transaction as the business write.
- The lock serializes concurrent requests using the same scope/key.
- Records expire after 24 hours.

The place-order route must use a customer-specific scope, store only the minimal response needed for replay, and never persist card data, credentials or payment secrets in the idempotency response.
