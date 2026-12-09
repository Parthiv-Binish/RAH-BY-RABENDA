INSERT INTO public.permissions (code, module, action, description)
VALUES
  ('catalogue.media.write', 'catalogue.media', 'write', 'Upload, publish and manage product media')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p
  ON p.code = 'catalogue.media.write'
WHERE r.code IN ('PRODUCT_MANAGER','PLATFORM_ADMIN')
ON CONFLICT DO NOTHING;
