-- Customer phone verification challenges are short-lived, one-time and server-only.
ALTER TABLE public.customer_addresses
  ADD COLUMN IF NOT EXISTS phone_verified_at timestamptz;

CREATE TABLE IF NOT EXISTS public.customer_phone_verification_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  address_id uuid NOT NULL REFERENCES public.customer_addresses(id) ON DELETE RESTRICT,
  phone_e164 text NOT NULL CHECK (phone_e164 ~ '^[+][1-9][0-9]{7,14}$'),
  code_hmac text NOT NULL CHECK (code_hmac ~ '^[0-9a-f]{64}$'),
  attempts smallint NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (expires_at > created_at)
);
CREATE OR REPLACE FUNCTION app_private.reset_customer_phone_verification()
RETURNS trigger LANGUAGE plpgsql AS $function$
BEGIN
  IF NEW.phone IS DISTINCT FROM OLD.phone THEN
    NEW.phone_verified_at := NULL;
    UPDATE public.customer_phone_verification_challenges SET consumed_at = now()
      WHERE address_id = OLD.id AND consumed_at IS NULL;
  END IF;
  RETURN NEW;
END;
$function$;
DROP TRIGGER IF EXISTS customer_phone_verification_reset ON public.customer_addresses;
CREATE TRIGGER customer_phone_verification_reset
  BEFORE UPDATE OF phone ON public.customer_addresses
  FOR EACH ROW EXECUTE FUNCTION app_private.reset_customer_phone_verification();

CREATE INDEX IF NOT EXISTS customer_phone_verification_rate_idx
  ON public.customer_phone_verification_challenges(customer_id, address_id, created_at DESC);
CREATE INDEX IF NOT EXISTS customer_phone_verification_active_idx
  ON public.customer_phone_verification_challenges(customer_id, address_id, expires_at DESC)
  WHERE consumed_at IS NULL;

ALTER TABLE public.customer_phone_verification_challenges ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.customer_phone_verification_challenges FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON public.customer_phone_verification_challenges FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON public.customer_phone_verification_challenges FROM authenticated;
  END IF;
END $$;

COMMENT ON TABLE public.customer_phone_verification_challenges IS
  'Short-lived HMAC-protected WhatsApp phone verification challenges; OTP plaintext is never stored.';
