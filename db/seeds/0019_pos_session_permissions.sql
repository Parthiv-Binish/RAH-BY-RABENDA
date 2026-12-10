INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code = 'pos.session.open'
WHERE r.code IN ('CASHIER', 'STORE_MANAGER')
ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code = 'pos.session.close'
WHERE r.code = 'STORE_MANAGER'
ON CONFLICT DO NOTHING;
