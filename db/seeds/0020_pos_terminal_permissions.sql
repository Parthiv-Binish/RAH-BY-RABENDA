INSERT INTO public.permissions (code,module,action,description)
VALUES ('pos.terminal.manage','pos.terminal','manage','Create and deactivate store-scoped POS terminals')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.role_permissions (role_id,permission_id)
SELECT r.id,p.id FROM public.roles r JOIN public.permissions p ON p.code='pos.terminal.manage'
WHERE r.code='POS_MANAGER'
ON CONFLICT DO NOTHING;
