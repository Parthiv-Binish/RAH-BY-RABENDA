INSERT INTO public.permissions (code, module, action, description)
VALUES
  ('orders.shipment.read', 'orders.shipment', 'read', 'Read shipment and tracking records'),
  ('orders.shipment.manage', 'orders.shipment', 'manage', 'Create shipments and update tracking milestones')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p
  ON p.code IN ('orders.shipment.read','orders.shipment.manage')
WHERE r.code IN ('WAREHOUSE_MANAGER','SUPPORT_AGENT','PLATFORM_ADMIN')
ON CONFLICT DO NOTHING;
