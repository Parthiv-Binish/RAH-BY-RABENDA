# Shipment creation and tracking

## Staff endpoints
- `GET /api/v1/admin/shipments`
- `POST /api/v1/admin/shipments/:orderId`
- `PATCH /api/v1/admin/shipments/:shipmentId/status`

Requires staff MFA and `orders.shipment.read/manage` permission.

## Current manual workflow
- A single full shipment can be created for an order only after it is PACKED and payment is CAPTURED.
- Staff records courier code and optional tracking/provider shipment identifiers.
- Staff records pickup scheduled, picked up, in transit, out for delivery, delivered, failed delivery and RTO milestones.
- Shipment events are append-only records; order status transitions are applied in the same transaction.
- A delivery retry after DELIVERY_FAILED moves through SHIPPED before OUT_FOR_DELIVERY.
- Customers can see courier, tracking number, shipment status and tracking event history in order detail.

## Limitations
- One shipment per order; split shipments are not supported.
- No carrier booking, label generation, tracking webhook or pickup scheduling API is configured. Updates are manual staff-entered milestones.
- COD dispatch and payment-on-delivery are not enabled by this workflow.
