INSERT INTO public.permissions (code, module, action, description)
VALUES
  ('warehouse.shipping_profile.read', 'warehouse.shipping_profile', 'read', 'Read warehouse pickup profiles'),
  ('warehouse.shipping_profile.manage', 'warehouse.shipping_profile', 'manage', 'Manage warehouse pickup profiles')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p
  ON p.code IN ('warehouse.shipping_profile.read','warehouse.shipping_profile.manage')
WHERE r.code IN ('WAREHOUSE_MANAGER','PLATFORM_ADMIN')
ON CONFLICT DO NOTHING;
