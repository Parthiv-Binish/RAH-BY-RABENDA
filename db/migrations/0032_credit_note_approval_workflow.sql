BEGIN;

ALTER TABLE public.credit_notes
  ADD COLUMN IF NOT EXISTS cgst_minor bigint,
  ADD COLUMN IF NOT EXISTS sgst_minor bigint,
  ADD COLUMN IF NOT EXISTS igst_minor bigint,
  ADD COLUMN IF NOT EXISTS cess_minor bigint,
  ADD COLUMN IF NOT EXISTS seller_snapshot jsonb,
  ADD COLUMN IF NOT EXISTS buyer_snapshot jsonb,
  ADD COLUMN IF NOT EXISTS place_of_supply text;

CREATE UNIQUE INDEX IF NOT EXISTS credit_notes_refund_request_unique_idx
  ON public.credit_notes(refund_request_id)
  WHERE refund_request_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.credit_note_drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  credit_note_number text NOT NULL UNIQUE,
  invoice_id uuid NOT NULL REFERENCES public.tax_invoices(id) ON DELETE RESTRICT,
  return_request_id uuid REFERENCES public.return_requests(id) ON DELETE RESTRICT,
  refund_request_id uuid NOT NULL REFERENCES public.refund_requests(id) ON DELETE RESTRICT,
  issue_date date NOT NULL,
  reason text NOT NULL,
  taxable_value_minor bigint NOT NULL CHECK (taxable_value_minor >= 0),
  cgst_minor bigint NOT NULL DEFAULT 0 CHECK (cgst_minor >= 0),
  sgst_minor bigint NOT NULL DEFAULT 0 CHECK (sgst_minor >= 0),
  igst_minor bigint NOT NULL DEFAULT 0 CHECK (igst_minor >= 0),
  cess_minor bigint NOT NULL DEFAULT 0 CHECK (cess_minor >= 0),
  tax_minor bigint NOT NULL CHECK (tax_minor >= 0),
  total_minor bigint NOT NULL CHECK (total_minor > 0),
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','PENDING_APPROVAL','ISSUED','REJECTED')),
  created_by uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  submitted_at timestamptz,
  approved_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  approved_at timestamptz,
  rejected_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  rejected_at timestamptz,
  rejection_reason text,
  issued_credit_note_id uuid UNIQUE REFERENCES public.credit_notes(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (tax_minor = cgst_minor + sgst_minor + igst_minor + cess_minor),
  CHECK (total_minor = taxable_value_minor + tax_minor),
  CHECK ((status = 'ISSUED') = (issued_credit_note_id IS NOT NULL)),
  CHECK ((status = 'ISSUED') = (approved_by IS NOT NULL AND approved_at IS NOT NULL)),
  CHECK ((status = 'REJECTED') = (rejected_by IS NOT NULL AND rejected_at IS NOT NULL AND rejection_reason IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS credit_note_drafts_status_created_idx
  ON public.credit_note_drafts(status, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS credit_note_drafts_active_refund_unique_idx
  ON public.credit_note_drafts(refund_request_id)
  WHERE status <> 'REJECTED';

ALTER TABLE public.credit_note_drafts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.credit_note_drafts FROM PUBLIC;
DO $body$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON public.credit_note_drafts FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON public.credit_note_drafts FROM authenticated;
  END IF;
END $body$;

COMMENT ON TABLE public.credit_note_drafts IS 'Maker-checker credit note drafts; tax values are supplied by finance and issuance is immutable.';

DROP TRIGGER IF EXISTS credit_note_drafts_updated_at ON public.credit_note_drafts;
CREATE TRIGGER credit_note_drafts_updated_at
  BEFORE UPDATE ON public.credit_note_drafts
  FOR EACH ROW EXECUTE FUNCTION app_private.set_updated_at();

COMMIT;
