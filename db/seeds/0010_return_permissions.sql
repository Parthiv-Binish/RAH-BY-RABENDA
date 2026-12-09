INSERT INTO public.permissions (code, module, action, description)
VALUES
  ('orders.return.read', 'orders.return', 'read', 'Read customer return requests'),
  ('orders.return.manage', 'orders.return', 'manage', 'Approve, receive and inspect customer returns')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p
  ON p.code IN ('orders.return.read','orders.return.manage')
WHERE r.code IN ('SUPPORT_AGENT','WAREHOUSE_MANAGER','FINANCE','PLATFORM_ADMIN')
ON CONFLICT DO NOTHING;
