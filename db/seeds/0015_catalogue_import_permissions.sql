INSERT INTO public.permissions (code, module, action, description)
VALUES
  ('catalogue.import.read', 'catalogue.import', 'read', 'Read catalogue import validation jobs'),
  ('catalogue.import.commit', 'catalogue.import', 'commit', 'Commit validated catalogue import jobs')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p
  ON p.code IN ('catalogue.import.read','catalogue.import.commit')
WHERE r.code IN ('PRODUCT_MANAGER','PLATFORM_ADMIN')
ON CONFLICT DO NOTHING;
