-- Grants for admin workspaces introduced after the original reference-data seed.
-- Migrations run before seeds, so role grants must be applied here after roles exist.
INSERT INTO public.permissions(code,module,action,description)
VALUES
 ('crm.customer.note','crm.customer','note','Create staff-only customer CRM notes'),
 ('staff.manage','staff','manage','Provision, suspend and assign roles to staff accounts'),
 ('storefront.content.manage','storefront.content','manage','Create and review storefront content drafts'),
 ('storefront.content.publish','storefront.content','publish','Publish storefront content revisions'),
 ('reports.read','reports','read','Read aggregated sales, inventory and customer performance reports'),
 ('procurement.supplier.manage','procurement.supplier','manage','Create and update supplier master records')
ON CONFLICT(code) DO NOTHING;

INSERT INTO public.role_permissions(role_id,permission_id)
SELECT r.id,p.id FROM public.roles r CROSS JOIN public.permissions p
WHERE r.code='PLATFORM_ADMIN'
  AND p.code IN ('crm.customer.read','crm.customer.note','staff.manage','storefront.content.manage','storefront.content.publish','reports.read','procurement.supplier.manage')
ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions(role_id,permission_id)
SELECT r.id,p.id FROM public.roles r CROSS JOIN public.permissions p
WHERE r.code='SUPPORT_AGENT' AND p.code='crm.customer.note'
ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions(role_id,permission_id)
SELECT r.id,p.id FROM public.roles r CROSS JOIN public.permissions p
WHERE r.code='MARKETING_MANAGER' AND p.code='storefront.content.manage'
ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions(role_id,permission_id)
SELECT r.id,p.id FROM public.roles r CROSS JOIN public.permissions p
WHERE r.code='FINANCE' AND p.code='reports.read'
ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions(role_id,permission_id)
SELECT r.id,p.id FROM public.roles r CROSS JOIN public.permissions p
WHERE r.code='PROCUREMENT_MANAGER' AND p.code='procurement.supplier.manage'
ON CONFLICT DO NOTHING;
