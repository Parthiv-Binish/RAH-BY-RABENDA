INSERT INTO public.permissions (code, module, action, description)
VALUES
  ('catalogue.attribute.write', 'catalogue.attribute', 'write', 'Create catalogue attribute definitions and enum values')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p
  ON p.code = 'catalogue.attribute.write'
WHERE r.code IN ('PRODUCT_MANAGER','PLATFORM_ADMIN')
ON CONFLICT DO NOTHING;
