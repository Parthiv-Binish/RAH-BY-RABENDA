-- Audited staff provisioning and multi-role grants.
ALTER TABLE public.permissions
  ADD COLUMN IF NOT EXISTS description text;

INSERT INTO public.permissions (code, module, action, description)
VALUES ('staff.manage', 'staff', 'manage', 'Provision staff identities and manage role grants')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r CROSS JOIN public.permissions p
WHERE r.code = 'PLATFORM_ADMIN' AND p.code = 'staff.manage'
ON CONFLICT DO NOTHING;

CREATE INDEX IF NOT EXISTS staff_profiles_status_employee_idx
  ON public.staff_profiles(status, employee_code);

COMMENT ON TABLE public.staff_profiles IS
  'Staff must be explicitly provisioned by an authorised platform administrator; there is no public staff signup.';
