ALTER TABLE public.support_tickets
  ADD COLUMN IF NOT EXISTS received_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS acknowledgement_due_at timestamptz NOT NULL DEFAULT (now() + interval '48 hours'),
  ADD COLUMN IF NOT EXISTS acknowledged_at timestamptz,
  ADD COLUMN IF NOT EXISTS resolution_due_at timestamptz NOT NULL DEFAULT (now() + interval '1 month'),
  ADD COLUMN IF NOT EXISTS customer_copy_provided_at timestamptz;

CREATE INDEX IF NOT EXISTS support_tickets_acknowledgement_sla_idx
  ON public.support_tickets(acknowledgement_due_at, status)
  WHERE acknowledged_at IS NULL;
CREATE INDEX IF NOT EXISTS support_tickets_resolution_sla_idx
  ON public.support_tickets(resolution_due_at, status)
  WHERE resolved_at IS NULL;
