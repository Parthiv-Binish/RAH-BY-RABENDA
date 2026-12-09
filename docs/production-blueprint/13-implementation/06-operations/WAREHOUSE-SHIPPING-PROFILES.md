# Warehouse pickup profiles

## API
- `GET /api/v1/admin/warehouses/:warehouseId/shipping-profile`
- `PUT /api/v1/admin/warehouses/:warehouseId/shipping-profile`

Both routes require staff MFA and the exact warehouse-scoped `warehouse.shipping_profile.read/manage` permission. Platform administrators receive a global grant; warehouse managers must have a grant scoped to the requested warehouse.

## Data
- Active Indian pickup post office/PIN code.
- Pickup address lines.
- Dispatch contact name and phone.
- Active/inactive switch.

The API validates that the warehouse is active and the pickup post office belongs to an active Indian postal master record marked for delivery. Audit logs record the warehouse, post office and active flag only; contact details and address lines are excluded from audit snapshots.

These profiles are the origin-location input for the future courier quote adapter. They do not imply that any carrier has enabled pickup at that PIN code.
