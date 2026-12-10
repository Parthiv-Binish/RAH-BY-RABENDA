-- Transactional notification outbox: delivery happens after the business transaction commits.
CREATE TABLE IF NOT EXISTS public.notification_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel text NOT NULL CHECK (channel IN ('EMAIL', 'WHATSAPP')),
  recipient text NOT NULL,
  template_code text NOT NULL CHECK (template_code IN ('ORDER_PLACED')),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  idempotency_key text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'SENDING', 'SENT', 'FAILED')),
  attempts smallint NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  locked_at timestamptz,
  last_error_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  CHECK ((status = 'SENT') = (sent_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS notification_outbox_due_idx
  ON public.notification_outbox(next_attempt_at, created_at)
  WHERE status = 'PENDING';
CREATE INDEX IF NOT EXISTS notification_outbox_stale_idx
  ON public.notification_outbox(locked_at)
  WHERE status = 'SENDING';

ALTER TABLE public.notification_outbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.notification_outbox FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON public.notification_outbox FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON public.notification_outbox FROM authenticated;
  END IF;
END $$;

COMMENT ON TABLE public.notification_outbox IS
  'PII-bearing transactional delivery queue. API inserts within order transactions; server worker claims with SKIP LOCKED and retries idempotently.';
