INSERT INTO public.permissions (code, module, action, description)
VALUES ('audit.read', 'audit', 'read', 'Read redacted business and security audit history')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code = 'audit.read'
WHERE r.code = 'PLATFORM_ADMIN'
ON CONFLICT DO NOTHING;
