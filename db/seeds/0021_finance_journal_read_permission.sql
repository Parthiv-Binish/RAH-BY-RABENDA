INSERT INTO public.permissions (code, module, action, description)
VALUES ('finance.journal.read', 'finance.journal', 'read', 'Read financial journal register and posting status')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r
JOIN public.permissions p ON p.code = 'finance.journal.read'
WHERE r.code = 'FINANCE'
ON CONFLICT DO NOTHING;
