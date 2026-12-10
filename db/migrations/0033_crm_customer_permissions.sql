-- CRM customer 360 read access and staff-only notes.
INSERT INTO public.permissions (code, module, action, description)
VALUES
  ('crm.customer.read', 'crm.customer', 'read', 'Read privacy-minimised customer CRM profiles'),
  ('crm.customer.note', 'crm.customer', 'note', 'Create staff-only customer CRM notes')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r JOIN public.permissions p ON p.code = 'crm.customer.read'
WHERE r.code IN ('PLATFORM_ADMIN','SUPPORT_AGENT','CUSTOMER_SERVICE_MANAGER')
ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r JOIN public.permissions p ON p.code = 'crm.customer.note'
WHERE r.code IN ('PLATFORM_ADMIN','CUSTOMER_SERVICE_MANAGER')
ON CONFLICT DO NOTHING;
