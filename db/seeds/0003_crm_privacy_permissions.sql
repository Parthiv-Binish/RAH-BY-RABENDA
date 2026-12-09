INSERT INTO public.permissions (code, module, action, description)
VALUES
  ('support.ticket.read', 'support.ticket', 'read', 'Read assigned support tickets'),
  ('support.ticket.manage', 'support.ticket', 'manage', 'Assign and resolve support tickets'),
  ('consent.manage', 'consent', 'manage', 'Manage customer consent preferences and evidence'),
  ('privacy.request.read', 'privacy.request', 'read', 'Read privacy rights requests'),
  ('privacy.request.manage', 'privacy.request', 'manage', 'Verify and resolve privacy rights requests'),
  ('marketing.campaign.approve', 'marketing.campaign', 'approve', 'Approve marketing campaigns'),
  ('crm.customer.export', 'crm.customer', 'export', 'Export customer data with approval and audit')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p ON p.code IN ('support.ticket.read','support.ticket.manage','crm.customer.read','consent.read')
WHERE r.code = 'SUPPORT_AGENT'
ON CONFLICT DO NOTHING;
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p ON p.code IN ('consent.manage','privacy.request.read','privacy.request.manage','audit.read')
WHERE r.code = 'PLATFORM_ADMIN'
ON CONFLICT DO NOTHING;
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p ON p.code IN ('marketing.campaign.approve','marketing.campaign.manage','consent.read')
WHERE r.code = 'MARKETING_MANAGER'
ON CONFLICT DO NOTHING;
