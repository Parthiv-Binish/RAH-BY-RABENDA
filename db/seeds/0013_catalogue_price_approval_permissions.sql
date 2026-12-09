INSERT INTO public.permissions (code, module, action, description)
VALUES
  ('catalogue.price.approve', 'catalogue.price', 'approve', 'Approve effective-dated catalogue prices')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p
  ON p.code = 'catalogue.price.approve'
WHERE r.code IN ('FINANCE','PLATFORM_ADMIN')
ON CONFLICT DO NOTHING;
