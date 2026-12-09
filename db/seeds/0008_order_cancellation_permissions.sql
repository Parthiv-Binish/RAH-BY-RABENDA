INSERT INTO public.permissions (code, module, action, description)
VALUES
  ('orders.cancellation.read', 'orders.cancellation', 'read', 'Read customer order cancellation requests'),
  ('orders.cancellation.manage', 'orders.cancellation', 'manage', 'Approve or reject customer order cancellation requests')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p
  ON p.code IN ('orders.cancellation.read','orders.cancellation.manage')
WHERE r.code IN ('SUPPORT_AGENT','FINANCE','PLATFORM_ADMIN')
ON CONFLICT DO NOTHING;
