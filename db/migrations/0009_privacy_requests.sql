CREATE TABLE IF NOT EXISTS public.privacy_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_number text NOT NULL UNIQUE,
  requester_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  request_type text NOT NULL CHECK (request_type IN ('ACCESS', 'CORRECTION', 'ERASURE', 'CONSENT_WITHDRAWAL', 'GRIEVANCE', 'NOMINATION')),
  details text,
  status text NOT NULL DEFAULT 'RECEIVED' CHECK (status IN ('RECEIVED', 'VERIFICATION_REQUIRED', 'IN_PROGRESS', 'COMPLETED', 'REJECTED', 'CANCELLED')),
  verification_status text NOT NULL DEFAULT 'PENDING' CHECK (verification_status IN ('PENDING', 'VERIFIED', 'FAILED', 'NOT_REQUIRED')),
  assigned_to uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  received_at timestamptz NOT NULL DEFAULT now(),
  due_at timestamptz,
  resolved_at timestamptz,
  resolution_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS privacy_requests_requester_idx ON public.privacy_requests(requester_id, received_at DESC);
CREATE INDEX IF NOT EXISTS privacy_requests_queue_idx ON public.privacy_requests(status, received_at);
CREATE TABLE IF NOT EXISTS public.privacy_request_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  privacy_request_id uuid NOT NULL REFERENCES public.privacy_requests(id) ON DELETE RESTRICT,
  event_type text NOT NULL,
  from_status text,
  to_status text,
  actor_id uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS privacy_request_events_idx ON public.privacy_request_events(privacy_request_id, created_at DESC);
CREATE TABLE IF NOT EXISTS public.data_retention_policies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  data_category text NOT NULL UNIQUE,
  purpose text NOT NULL,
  retention_days integer CHECK (retention_days IS NULL OR retention_days > 0),
  legal_basis_note text NOT NULL,
  disposal_action text NOT NULL CHECK (disposal_action IN ('DELETE', 'ANONYMIZE', 'REVIEW')),
  approved_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  reviewed_at timestamptz,
  active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.data_deletion_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  privacy_request_id uuid NOT NULL REFERENCES public.privacy_requests(id) ON DELETE RESTRICT,
  job_type text NOT NULL CHECK (job_type IN ('DELETE', 'ANONYMIZE', 'PROCESSOR_PROPAGATION')),
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'RUNNING', 'COMPLETED', 'FAILED', 'ON_HOLD')),
  dry_run boolean NOT NULL DEFAULT true,
  result_summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);
CREATE OR REPLACE FUNCTION app_private.set_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;
DO $$ DECLARE table_name text; BEGIN
  FOREACH table_name IN ARRAY ARRAY['privacy_requests','data_retention_policies'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I_updated_at ON public.%I', table_name, table_name);
    EXECUTE format('CREATE TRIGGER %I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION app_private.set_updated_at()', table_name, table_name);
  END LOOP;
END $$;
CREATE OR REPLACE FUNCTION app_private.reject_privacy_event_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Privacy request events are append-only' USING ERRCODE = '55000'; END; $$;
DROP TRIGGER IF EXISTS privacy_request_events_immutable ON public.privacy_request_events;
CREATE TRIGGER privacy_request_events_immutable BEFORE UPDATE OR DELETE ON public.privacy_request_events FOR EACH ROW EXECUTE FUNCTION app_private.reject_privacy_event_mutation();
ALTER TABLE public.privacy_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.privacy_request_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.data_retention_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.data_deletion_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.privacy_requests, public.privacy_request_events, public.data_retention_policies, public.data_deletion_jobs FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN REVOKE ALL ON public.privacy_requests, public.privacy_request_events, public.data_retention_policies, public.data_deletion_jobs FROM anon; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN REVOKE ALL ON public.privacy_requests, public.privacy_request_events, public.data_retention_policies, public.data_deletion_jobs FROM authenticated; END IF;
END $$;
