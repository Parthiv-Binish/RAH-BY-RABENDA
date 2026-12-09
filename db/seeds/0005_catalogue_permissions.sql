INSERT INTO public.permissions (code, module, action, description)
VALUES ('catalogue.product.read','catalogue.product','read','Read product catalogue in admin'),('catalogue.product.write','catalogue.product','write','Create and edit products and variants'),('catalogue.product.publish','catalogue.product','publish','Publish reviewed products to storefront')
ON CONFLICT (code) DO NOTHING;
INSERT INTO public.roles (code, name, description, scope_type, is_system)
VALUES ('CATALOGUE_MANAGER','Catalogue manager','Create, edit and publish catalogue products','GLOBAL',true)
ON CONFLICT (code) DO NOTHING;
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p ON p.code IN ('catalogue.product.read','catalogue.product.write','catalogue.product.publish')
WHERE r.code IN ('PLATFORM_ADMIN','CATALOGUE_MANAGER')
ON CONFLICT DO NOTHING;
