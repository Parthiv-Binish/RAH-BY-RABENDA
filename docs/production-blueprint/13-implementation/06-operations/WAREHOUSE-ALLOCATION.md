# Single-warehouse cart allocation

The inventory allocation helper finds one active warehouse with:
- An active warehouse pickup profile.
- An active Indian pickup post office/PIN code.
- Sufficient available stock for every cart line.
- Known positive shipping weight for every variant.

The helper returns one warehouse ID, pickup PIN code, reservation requests and total shipment weight. It deliberately returns no allocation when a cart would require split fulfilment across multiple warehouses.

This is a read-only allocation preview. It does not reserve stock. The order transaction must call `reserveStock`, which rechecks available quantities and updates stock balances, reservation rows and the append-only stock ledger atomically. If stock changes after the preview, order creation must roll back and refresh allocation.
