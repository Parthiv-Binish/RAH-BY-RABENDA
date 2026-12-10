-- Staff administration is restricted to platform administrators.
INSERT INTO public.permissions(code,module,action,description)
VALUES ('staff.manage','staff','manage','Provision, suspend and assign roles to staff accounts')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.role_permissions(role_id,permission_id)
SELECT r.id,p.id FROM public.roles r CROSS JOIN public.permissions p
WHERE r.code='PLATFORM_ADMIN' AND p.code='staff.manage'
ON CONFLICT DO NOTHING;
