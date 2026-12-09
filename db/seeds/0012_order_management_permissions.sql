INSERT INTO public.permissions (code, module, action, description)
VALUES
  ('orders.read', 'orders', 'read', 'Read order queues and order details'),
  ('orders.manage', 'orders', 'manage', 'Advance order fulfilment status')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p
  ON p.code IN ('orders.read','orders.manage')
WHERE r.code IN ('SUPPORT_AGENT','WAREHOUSE_MANAGER','FINANCE','PLATFORM_ADMIN')
ON CONFLICT DO NOTHING;
