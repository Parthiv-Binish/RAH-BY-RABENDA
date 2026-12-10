-- An issued tax invoice is a legal financial snapshot: freeze its header as well as its lines.
-- Legacy rows created before issuance timestamps were consistently populated retain their original
-- creation timestamp; this does not invent an invoice date or change invoice numbering.
UPDATE public.tax_invoices
SET issued_at = created_at
WHERE status = 'ISSUED' AND issued_at IS NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.tax_invoices'::regclass
      AND conname = 'tax_invoices_issued_at_required'
  ) THEN
    ALTER TABLE public.tax_invoices
      ADD CONSTRAINT tax_invoices_issued_at_required
      CHECK (status <> 'ISSUED' OR issued_at IS NOT NULL);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION app_private.protect_issued_tax_invoice()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status = 'ISSUED' THEN
      RAISE EXCEPTION 'Issued tax invoices cannot be deleted'
        USING ERRCODE = '55000';
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.status = 'ISSUED' THEN
    RAISE EXCEPTION 'Issued tax invoices are immutable'
      USING ERRCODE = '55000';
  END IF;

  IF OLD.status <> 'DRAFT' OR NEW.status NOT IN ('DRAFT', 'ISSUED') THEN
    RAISE EXCEPTION 'Only draft invoices can be edited or issued'
      USING ERRCODE = '55000';
  END IF;

  IF NEW.status = 'ISSUED' THEN
    IF NEW.issued_at IS NULL
      OR (to_jsonb(NEW) - ARRAY['status', 'issued_at']) <>
         (to_jsonb(OLD) - ARRAY['status', 'issued_at']) THEN
      RAISE EXCEPTION 'Issuing an invoice may only set status and issued_at'
        USING ERRCODE = '55000';
    END IF;
  ELSIF NEW.issued_at IS NOT NULL THEN
    RAISE EXCEPTION 'Draft invoices cannot have an issued_at timestamp'
      USING ERRCODE = '55000';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tax_invoices_immutable ON public.tax_invoices;
CREATE TRIGGER tax_invoices_immutable
BEFORE UPDATE OR DELETE ON public.tax_invoices
FOR EACH ROW EXECUTE FUNCTION app_private.protect_issued_tax_invoice();

COMMENT ON FUNCTION app_private.protect_issued_tax_invoice() IS
  'Allows draft invoice editing and a one-way issue transition; issued invoice headers are immutable.';
