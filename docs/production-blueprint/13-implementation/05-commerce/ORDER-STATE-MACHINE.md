# Order status state machine

Order fulfilment state changes are centralized in `apps/api/src/modules/orders/state-machine.ts`.

- Every transition locks the order row with `SELECT ... FOR UPDATE`.
- Invalid, skipped, reversed, and terminal-state transitions are rejected.
- The order status update and append-only `order_events` row occur inside the caller's transaction.
- Callers must commit only after all related workflow operations succeed.

The state machine does not itself capture payments, issue refunds, consume inventory, or call a courier. Those side effects must be coordinated by the workflow service in the same transaction where possible, or through an outbox for external systems. In particular, the application must not mark an order fulfilled merely because a browser reports a payment success.

Unit tests cover the forward fulfilment path, cancellation, delivery failure, return-to-origin, and terminal-state rejection.
