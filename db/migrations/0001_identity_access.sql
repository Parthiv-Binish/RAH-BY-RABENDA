-- Identity/access foundation. auth_subject is unique within an OIDC issuer.
-- Do not grant browser roles direct access to these tables. The API uses a dedicated DB role.

CREATE SCHEMA IF NOT EXISTS app_private;

CREATE TABLE IF NOT EXISTS public.app_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_issuer text NOT NULL,
  auth_subject text NOT NULL,
  user_type text NOT NULL CHECK (user_type IN ('CUSTOMER', 'STAFF', 'SERVICE')),
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED', 'CLOSED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (auth_issuer, auth_subject)
);

CREATE TABLE IF NOT EXISTS public.staff_profiles (
  user_id uuid PRIMARY KEY REFERENCES public.app_users(id) ON DELETE RESTRICT,
  employee_code text NOT NULL UNIQUE,
  department text,
  job_title text,
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE', 'SUSPENDED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  description text,
  scope_type text NOT NULL DEFAULT 'GLOBAL' CHECK (scope_type IN ('GLOBAL', 'STORE', 'WAREHOUSE')),
  is_system boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  module text NOT NULL,
  action text NOT NULL,
  description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (module, action)
);

CREATE TABLE IF NOT EXISTS public.role_permissions (
  role_id uuid NOT NULL REFERENCES public.roles(id) ON DELETE RESTRICT,
  permission_id uuid NOT NULL REFERENCES public.permissions(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE IF NOT EXISTS public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  role_id uuid NOT NULL REFERENCES public.roles(id) ON DELETE RESTRICT,
  scope_type text NOT NULL DEFAULT 'GLOBAL' CHECK (scope_type IN ('GLOBAL', 'STORE', 'WAREHOUSE')),
  scope_id uuid,
  granted_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  granted_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  CHECK ((scope_type = 'GLOBAL' AND scope_id IS NULL) OR (scope_type <> 'GLOBAL' AND scope_id IS NOT NULL)),
  CHECK (expires_at IS NULL OR expires_at > granted_at)
);
CREATE UNIQUE INDEX IF NOT EXISTS user_roles_unique_scope
  ON public.user_roles (user_id, role_id, scope_type, COALESCE(scope_id, '00000000-0000-0000-0000-000000000000'::uuid));
CREATE INDEX IF NOT EXISTS user_roles_user_idx ON public.user_roles(user_id, expires_at);
CREATE INDEX IF NOT EXISTS role_permissions_permission_idx ON public.role_permissions(permission_id);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text,
  before_json jsonb,
  after_json jsonb,
  reason text,
  correlation_id text,
  source_ip inet,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_logs_actor_created_idx ON public.audit_logs(actor_id, created_at DESC);
CREATE INDEX IF NOT EXISTS audit_logs_entity_idx ON public.audit_logs(entity_type, entity_id, created_at DESC);
CREATE INDEX IF NOT EXISTS audit_logs_correlation_idx ON public.audit_logs(correlation_id) WHERE correlation_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.consent_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  purpose text NOT NULL CHECK (purpose IN ('MARKETING_EMAIL', 'MARKETING_SMS', 'MARKETING_WHATSAPP', 'PERSONALIZATION', 'ANALYTICS')),
  channel text NOT NULL CHECK (channel IN ('EMAIL', 'SMS', 'WHATSAPP', 'WEB', 'APP')),
  decision text NOT NULL CHECK (decision IN ('GRANTED', 'WITHDRAWN', 'DENIED')),
  policy_version text NOT NULL,
  captured_via text NOT NULL,
  evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS consent_events_user_purpose_created_idx ON public.consent_events(user_id, purpose, channel, created_at DESC);

CREATE OR REPLACE FUNCTION app_private.reject_immutable_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Records in % are append-only', TG_TABLE_NAME USING ERRCODE = '55000';
END;
$$;
DROP TRIGGER IF EXISTS audit_logs_immutable ON public.audit_logs;
CREATE TRIGGER audit_logs_immutable BEFORE UPDATE OR DELETE ON public.audit_logs FOR EACH ROW EXECUTE FUNCTION app_private.reject_immutable_mutation();
DROP TRIGGER IF EXISTS consent_events_immutable ON public.consent_events;
CREATE TRIGGER consent_events_immutable BEFORE UPDATE OR DELETE ON public.consent_events FOR EACH ROW EXECUTE FUNCTION app_private.reject_immutable_mutation();

-- Default-deny browser access. API connections must use a dedicated server-side role.
ALTER TABLE public.app_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consent_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_users, public.staff_profiles, public.roles, public.permissions, public.role_permissions, public.user_roles, public.audit_logs, public.consent_events FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON public.app_users, public.staff_profiles, public.roles, public.permissions, public.role_permissions, public.user_roles, public.audit_logs, public.consent_events FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON public.app_users, public.staff_profiles, public.roles, public.permissions, public.role_permissions, public.user_roles, public.audit_logs, public.consent_events FROM authenticated;
  END IF;
END $$;

COMMENT ON TABLE public.audit_logs IS 'Append-only security and business audit trail; redact PII before writing snapshots.';
COMMENT ON TABLE public.consent_events IS 'Append-only purpose/channel consent evidence; derive current status from latest event.';
COMMENT ON TABLE public.user_roles IS 'RBAC grants scoped globally, by store, or by warehouse; API must enforce scope on every request.';
