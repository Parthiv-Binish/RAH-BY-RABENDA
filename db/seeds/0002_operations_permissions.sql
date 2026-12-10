INSERT INTO public.permissions (code, module, action, description)
VALUES
  ('procurement.purchase_order.read', 'procurement.purchase_order', 'read', 'Read supplier purchase orders'),
  ('procurement.purchase_order.write', 'procurement.purchase_order', 'write', 'Create and edit purchase orders'),
  ('procurement.purchase_order.approve', 'procurement.purchase_order', 'approve', 'Approve supplier purchase orders'),
  ('production.order.manage', 'production.order', 'manage', 'Manage production orders and batches'),
  ('shipping.shipment.manage', 'shipping.shipment', 'manage', 'Manage shipment and courier operations'),
  ('pos.session.open', 'pos.session', 'open', 'Open a POS cashier session'),
  ('pos.session.close', 'pos.session', 'close', 'Close and reconcile a POS cashier session'),
  ('pos.refund.request', 'pos.refund', 'request', 'Request POS refund'),
  ('pos.refund.approve', 'pos.refund', 'approve', 'Approve POS refund'),
  ('inventory.adjust', 'inventory', 'adjust', 'Adjust warehouse stock with reason and ledger entry'),
  ('inventory.transfer', 'inventory', 'transfer', 'Transfer stock between warehouses'),
  ('inventory.count.create', 'inventory.count', 'create', 'Create warehouse cycle counts'),
  ('inventory.count.submit', 'inventory.count', 'submit', 'Submit physical cycle count results'),
  ('inventory.count.approve', 'inventory.count', 'approve', 'Approve stock count variances'),
  ('supplier.invoice.approve', 'supplier.invoice', 'approve', 'Approve supplier invoices')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.roles (code, name, description, scope_type, is_system)
VALUES
  ('PROCUREMENT_MANAGER', 'Procurement manager', 'Supplier and purchase order operations', 'GLOBAL', true),
  ('PRODUCTION_MANAGER', 'Production manager', 'Manufacturing and quality operations', 'GLOBAL', true),
  ('LOGISTICS_MANAGER', 'Logistics manager', 'Shipment and fulfilment operations', 'GLOBAL', true),
  ('POS_MANAGER', 'POS manager', 'Store-scoped POS and cash reconciliation', 'STORE', true)
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p ON p.code IN (
  'procurement.purchase_order.read','procurement.purchase_order.write','procurement.purchase_order.approve','supplier.invoice.approve'
) WHERE r.code = 'PROCUREMENT_MANAGER'
ON CONFLICT DO NOTHING;
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p ON p.code IN ('production.order.manage','inventory.read')
WHERE r.code = 'PRODUCTION_MANAGER'
ON CONFLICT DO NOTHING;
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p ON p.code IN ('shipping.shipment.manage','orders.read','orders.fulfil')
WHERE r.code = 'LOGISTICS_MANAGER'
ON CONFLICT DO NOTHING;
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p ON p.code IN ('pos.session.open','pos.session.close','pos.sale.create','pos.refund.request')
WHERE r.code = 'POS_MANAGER'
ON CONFLICT DO NOTHING;
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p ON p.code IN ('inventory.adjust','inventory.transfer','inventory.count.create','inventory.count.submit','inventory.count.approve')
WHERE r.code = 'WAREHOUSE_MANAGER'
ON CONFLICT DO NOTHING;
