CREATE TABLE IF NOT EXISTS public.cookie_consent_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  visitor_key_hash text NOT NULL,
  user_id uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  necessary boolean NOT NULL DEFAULT true CHECK (necessary = true),
  analytics boolean NOT NULL DEFAULT false,
  personalization boolean NOT NULL DEFAULT false,
  marketing boolean NOT NULL DEFAULT false,
  policy_version text NOT NULL,
  source text NOT NULL DEFAULT 'WEB_COOKIE_BANNER',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cookie_consent_visitor_created_idx ON public.cookie_consent_events(visitor_key_hash, created_at DESC);
CREATE OR REPLACE FUNCTION app_private.reject_cookie_consent_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Cookie consent evidence is append-only' USING ERRCODE = '55000'; END; $$;
DROP TRIGGER IF EXISTS cookie_consent_immutable ON public.cookie_consent_events;
CREATE TRIGGER cookie_consent_immutable BEFORE UPDATE OR DELETE ON public.cookie_consent_events FOR EACH ROW EXECUTE FUNCTION app_private.reject_cookie_consent_mutation();
ALTER TABLE public.cookie_consent_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cookie_consent_events FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN REVOKE ALL ON public.cookie_consent_events FROM anon; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN REVOKE ALL ON public.cookie_consent_events FROM authenticated; END IF;
END $$;
COMMENT ON TABLE public.cookie_consent_events IS 'Append-only cookie category preferences; necessary cookies are always enabled, optional categories default off.';
