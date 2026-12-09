INSERT INTO public.departments (code, name, sort_order)
VALUES ('MEN', 'Men', 10), ('WOMEN', 'Women', 20), ('KIDS', 'Kids', 30), ('LIFESTYLE', 'Lifestyle', 40)
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.countries (iso2, name)
VALUES ('IN', 'India')
ON CONFLICT (iso2) DO NOTHING;

INSERT INTO public.permissions (code, module, action, description)
VALUES
  ('master_data.department.read', 'master_data.department', 'read', 'Read department master data'),
  ('master_data.department.write', 'master_data.department', 'write', 'Create and update department master data'),
  ('master_data.category.read', 'master_data.category', 'read', 'Read category master data'),
  ('master_data.category.write', 'master_data.category', 'write', 'Create and update category master data'),
  ('master_data.attribute.write', 'master_data.attribute', 'write', 'Create and update product attributes'),
  ('catalogue.product.read', 'catalogue.product', 'read', 'Read product catalogue'),
  ('catalogue.product.write', 'catalogue.product', 'write', 'Create and edit products'),
  ('catalogue.product.publish', 'catalogue.product', 'publish', 'Publish or unpublish products'),
  ('inventory.read', 'inventory', 'read', 'Read inventory'),
  ('inventory.adjust', 'inventory', 'adjust', 'Adjust stock with reason and approval'),
  ('orders.read', 'orders', 'read', 'Read orders'),
  ('orders.fulfil', 'orders', 'fulfil', 'Process order fulfilment'),
  ('orders.refund.request', 'orders.refund', 'request', 'Request a refund'),
  ('orders.refund.approve', 'orders.refund', 'approve', 'Approve a refund'),
  ('pos.sale.create', 'pos.sale', 'create', 'Create POS sales'),
  ('crm.customer.read', 'crm.customer', 'read', 'Read customer CRM records'),
  ('consent.read', 'consent', 'read', 'Read consent history'),
  ('marketing.campaign.manage', 'marketing.campaign', 'manage', 'Manage marketing campaigns'),
  ('finance.reconcile', 'finance', 'reconcile', 'Reconcile payment and finance records'),
  ('audit.read', 'audit', 'read', 'Read audit records')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.roles (code, name, description, scope_type, is_system)
VALUES
  ('PLATFORM_ADMIN', 'Platform administrator', 'Privileged platform administration', 'GLOBAL', true),
  ('PRODUCT_MANAGER', 'Product manager', 'Catalogue and master data management', 'GLOBAL', true),
  ('STORE_MANAGER', 'Store manager', 'Store-scoped order and POS operations', 'STORE', true),
  ('WAREHOUSE_MANAGER', 'Warehouse manager', 'Warehouse-scoped stock and fulfilment operations', 'WAREHOUSE', true),
  ('CASHIER', 'Cashier', 'Store-scoped POS sales', 'STORE', true),
  ('SUPPORT_AGENT', 'Support agent', 'Customer support and order visibility', 'GLOBAL', true),
  ('MARKETING_MANAGER', 'Marketing manager', 'Consent-aware campaign operations', 'GLOBAL', true),
  ('FINANCE', 'Finance', 'Reconciliation and refund approval', 'GLOBAL', true)
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r CROSS JOIN public.permissions p
WHERE r.code = 'PLATFORM_ADMIN'
ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p ON p.code IN (
  'master_data.department.read','master_data.department.write','master_data.category.read',
  'master_data.category.write','master_data.attribute.write','catalogue.product.read',
  'catalogue.product.write','catalogue.product.publish'
) WHERE r.code = 'PRODUCT_MANAGER'
ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p ON p.code IN (
  'orders.read','orders.fulfil','pos.sale.create','inventory.read'
) WHERE r.code = 'STORE_MANAGER'
ON CONFLICT DO NOTHING;
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p ON p.code IN (
  'inventory.read','inventory.adjust','orders.read','orders.fulfil'
) WHERE r.code = 'WAREHOUSE_MANAGER'
ON CONFLICT DO NOTHING;
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p ON p.code IN ('pos.sale.create','orders.read')
WHERE r.code = 'CASHIER'
ON CONFLICT DO NOTHING;
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p ON p.code IN ('orders.read','crm.customer.read','consent.read')
WHERE r.code = 'SUPPORT_AGENT'
ON CONFLICT DO NOTHING;
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p ON p.code IN ('consent.read','marketing.campaign.manage')
WHERE r.code = 'MARKETING_MANAGER'
ON CONFLICT DO NOTHING;
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p ON p.code IN ('finance.reconcile','orders.refund.approve','orders.read','audit.read')
WHERE r.code = 'FINANCE'
ON CONFLICT DO NOTHING;
