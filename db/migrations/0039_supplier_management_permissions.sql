INSERT INTO public.permissions(code,module,action,description)
VALUES ('procurement.supplier.manage','procurement.supplier','manage','Create and update supplier master records')
ON CONFLICT(code) DO NOTHING;
INSERT INTO public.role_permissions(role_id,permission_id)
SELECT r.id,p.id FROM public.roles r CROSS JOIN public.permissions p
WHERE r.code IN ('PLATFORM_ADMIN','PROCUREMENT_MANAGER') AND p.code='procurement.supplier.manage'
ON CONFLICT DO NOTHING;
