INSERT INTO public.permissions(code,module,action,description)
VALUES ('reports.read','reports','read','Read aggregated sales, inventory and customer performance reports')
ON CONFLICT(code) DO NOTHING;
INSERT INTO public.role_permissions(role_id,permission_id)
SELECT r.id,p.id FROM public.roles r CROSS JOIN public.permissions p
WHERE r.code IN ('PLATFORM_ADMIN','FINANCE') AND p.code='reports.read'
ON CONFLICT DO NOTHING;
