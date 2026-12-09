INSERT INTO public.permissions (code, module, action, description)
VALUES
  ('finance.checkout_policy.read', 'finance.checkout_policy', 'read', 'Read checkout tax pricing policies'),
  ('finance.checkout_policy.manage', 'finance.checkout_policy', 'manage', 'Create and activate checkout tax pricing policies')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p
  ON p.code IN ('finance.checkout_policy.read','finance.checkout_policy.manage')
WHERE r.code IN ('FINANCE','PLATFORM_ADMIN')
ON CONFLICT DO NOTHING;
