INSERT INTO public.permissions (code, module, action, description)
VALUES ('inventory.replenishment.configure', 'inventory.replenishment', 'configure',
  'Configure warehouse and variant replenishment thresholds')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code = 'inventory.replenishment.configure'
WHERE r.code = 'WAREHOUSE_MANAGER'
ON CONFLICT DO NOTHING;
