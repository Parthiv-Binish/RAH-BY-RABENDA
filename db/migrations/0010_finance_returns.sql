-- Finance, tax invoice, returns, settlement and double-entry journal foundations.
CREATE TABLE IF NOT EXISTS public.tax_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number text NOT NULL UNIQUE,
  order_id uuid NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE RESTRICT,
  invoice_date date NOT NULL,
  seller_snapshot jsonb NOT NULL,
  buyer_snapshot jsonb NOT NULL,
  place_of_supply text,
  currency char(3) NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  taxable_value_minor bigint NOT NULL CHECK (taxable_value_minor >= 0),
  cgst_minor bigint NOT NULL DEFAULT 0 CHECK (cgst_minor >= 0),
  sgst_minor bigint NOT NULL DEFAULT 0 CHECK (sgst_minor >= 0),
  igst_minor bigint NOT NULL DEFAULT 0 CHECK (igst_minor >= 0),
  cess_minor bigint NOT NULL DEFAULT 0 CHECK (cess_minor >= 0),
  discount_minor bigint NOT NULL DEFAULT 0 CHECK (discount_minor >= 0),
  shipping_minor bigint NOT NULL DEFAULT 0 CHECK (shipping_minor >= 0),
  total_minor bigint NOT NULL CHECK (total_minor >= 0),
  status text NOT NULL DEFAULT 'ISSUED' CHECK (status IN ('DRAFT', 'ISSUED', 'CANCELLED')),
  issued_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.tax_invoice_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id uuid NOT NULL REFERENCES public.tax_invoices(id) ON DELETE RESTRICT,
  order_item_id uuid REFERENCES public.order_items(id) ON DELETE RESTRICT,
  description_snapshot text NOT NULL,
  hsn_sac_snapshot text,
  quantity numeric(12,3) NOT NULL CHECK (quantity > 0),
  unit_price_minor bigint NOT NULL CHECK (unit_price_minor >= 0),
  taxable_value_minor bigint NOT NULL CHECK (taxable_value_minor >= 0),
  gst_rate numeric(5,2) CHECK (gst_rate IS NULL OR gst_rate BETWEEN 0 AND 100),
  cgst_minor bigint NOT NULL DEFAULT 0 CHECK (cgst_minor >= 0),
  sgst_minor bigint NOT NULL DEFAULT 0 CHECK (sgst_minor >= 0),
  igst_minor bigint NOT NULL DEFAULT 0 CHECK (igst_minor >= 0),
  cess_minor bigint NOT NULL DEFAULT 0 CHECK (cess_minor >= 0),
  line_total_minor bigint NOT NULL CHECK (line_total_minor >= 0)
);
CREATE INDEX IF NOT EXISTS tax_invoice_items_invoice_idx ON public.tax_invoice_items(invoice_id);

CREATE TABLE IF NOT EXISTS public.return_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  return_number text NOT NULL UNIQUE,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  customer_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'REQUESTED' CHECK (status IN ('REQUESTED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'PICKUP_SCHEDULED', 'RECEIVED', 'INSPECTED', 'REFUND_PENDING', 'EXCHANGED', 'COMPLETED', 'CANCELLED')),
  reason_code text NOT NULL,
  customer_note text,
  requested_at timestamptz NOT NULL DEFAULT now(),
  approved_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS return_requests_order_idx ON public.return_requests(order_id, requested_at DESC);
CREATE TABLE IF NOT EXISTS public.return_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  return_request_id uuid NOT NULL REFERENCES public.return_requests(id) ON DELETE RESTRICT,
  order_item_id uuid NOT NULL REFERENCES public.order_items(id) ON DELETE RESTRICT,
  quantity integer NOT NULL CHECK (quantity > 0),
  disposition text CHECK (disposition IN ('RESTOCK', 'QUARANTINE', 'REPAIR', 'WRITE_OFF')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(return_request_id, order_item_id)
);
CREATE TABLE IF NOT EXISTS public.return_inspections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  return_item_id uuid NOT NULL REFERENCES public.return_items(id) ON DELETE RESTRICT,
  inspector_id uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  result text NOT NULL CHECK (result IN ('PENDING', 'PASS', 'FAIL', 'CONDITIONAL')),
  condition_notes text,
  evidence_storage_keys jsonb NOT NULL DEFAULT '[]'::jsonb,
  inspected_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.credit_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  credit_note_number text NOT NULL UNIQUE,
  invoice_id uuid NOT NULL REFERENCES public.tax_invoices(id) ON DELETE RESTRICT,
  return_request_id uuid REFERENCES public.return_requests(id) ON DELETE RESTRICT,
  refund_request_id uuid REFERENCES public.refund_requests(id) ON DELETE RESTRICT,
  issue_date date NOT NULL,
  reason text NOT NULL,
  taxable_value_minor bigint NOT NULL CHECK (taxable_value_minor >= 0),
  tax_minor bigint NOT NULL CHECK (tax_minor >= 0),
  total_minor bigint NOT NULL CHECK (total_minor >= 0),
  created_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.settlement_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL,
  provider_settlement_id text NOT NULL,
  currency char(3) NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  gross_minor bigint NOT NULL,
  fee_minor bigint NOT NULL DEFAULT 0,
  fee_tax_minor bigint NOT NULL DEFAULT 0,
  net_minor bigint NOT NULL,
  status text NOT NULL DEFAULT 'IMPORTED' CHECK (status IN ('IMPORTED', 'MATCHED', 'PARTIALLY_MATCHED', 'DISPUTED', 'CLOSED')),
  settled_at timestamptz,
  imported_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(provider, provider_settlement_id)
);
CREATE TABLE IF NOT EXISTS public.settlement_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  settlement_batch_id uuid NOT NULL REFERENCES public.settlement_batches(id) ON DELETE RESTRICT,
  payment_transaction_id uuid REFERENCES public.payment_transactions(id) ON DELETE RESTRICT,
  provider_reference text NOT NULL,
  gross_minor bigint NOT NULL,
  fee_minor bigint NOT NULL DEFAULT 0,
  fee_tax_minor bigint NOT NULL DEFAULT 0,
  net_minor bigint NOT NULL,
  match_status text NOT NULL DEFAULT 'UNMATCHED' CHECK (match_status IN ('UNMATCHED', 'MATCHED', 'VARIANCE', 'IGNORED')),
  UNIQUE(settlement_batch_id, provider_reference)
);

CREATE TABLE IF NOT EXISTS public.reconciliation_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reconciliation_type text NOT NULL CHECK (reconciliation_type IN ('PAYMENT', 'SETTLEMENT', 'REFUND', 'INVENTORY', 'ORDER', 'POS_CASH')),
  source text NOT NULL,
  status text NOT NULL DEFAULT 'RUNNING' CHECK (status IN ('RUNNING', 'COMPLETED', 'COMPLETED_WITH_VARIANCE', 'FAILED')),
  records_checked integer NOT NULL DEFAULT 0,
  matched_count integer NOT NULL DEFAULT 0,
  variance_count integer NOT NULL DEFAULT 0,
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  summary jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE TABLE IF NOT EXISTS public.reconciliation_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL REFERENCES public.reconciliation_runs(id) ON DELETE RESTRICT,
  record_type text NOT NULL,
  record_id text NOT NULL,
  source_amount_minor bigint,
  system_amount_minor bigint,
  variance_minor bigint,
  status text NOT NULL DEFAULT 'UNMATCHED' CHECK (status IN ('UNMATCHED', 'MATCHED', 'VARIANCE', 'RESOLVED', 'IGNORED')),
  resolution_note text,
  resolved_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  resolved_at timestamptz,
  UNIQUE(run_id, record_type, record_id)
);

CREATE TABLE IF NOT EXISTS public.finance_journals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  journal_number text NOT NULL UNIQUE,
  journal_date date NOT NULL,
  source_type text NOT NULL,
  source_id text NOT NULL,
  description text NOT NULL,
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'POSTED', 'REVERSED')),
  idempotency_key text NOT NULL UNIQUE,
  payload_hash text NOT NULL,
  posted_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  posted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.finance_journal_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  journal_id uuid NOT NULL REFERENCES public.finance_journals(id) ON DELETE RESTRICT,
  line_number integer NOT NULL,
  account_code text NOT NULL,
  debit_minor bigint NOT NULL DEFAULT 0 CHECK (debit_minor >= 0),
  credit_minor bigint NOT NULL DEFAULT 0 CHECK (credit_minor >= 0),
  currency char(3) NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  dimensions jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(journal_id, line_number),
  CHECK ((debit_minor > 0 AND credit_minor = 0) OR (credit_minor > 0 AND debit_minor = 0))
);
CREATE INDEX IF NOT EXISTS finance_journal_lines_account_idx ON public.finance_journal_lines(account_code, created_at DESC);

CREATE OR REPLACE FUNCTION app_private.set_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;
DO $$ DECLARE table_name text; BEGIN
  FOREACH table_name IN ARRAY ARRAY['return_requests'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I_updated_at ON public.%I', table_name, table_name);
    EXECUTE format('CREATE TRIGGER %I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION app_private.set_updated_at()', table_name, table_name);
  END LOOP;
END $$;
CREATE OR REPLACE FUNCTION app_private.reject_finance_snapshot_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Financial snapshots and journal lines are immutable' USING ERRCODE = '55000'; END; $$;
DO $$ DECLARE table_name text; BEGIN
  FOREACH table_name IN ARRAY ARRAY['tax_invoice_items','credit_notes','finance_journal_lines'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I_immutable ON public.%I', table_name, table_name);
    EXECUTE format('CREATE TRIGGER %I_immutable BEFORE UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION app_private.reject_finance_snapshot_mutation()', table_name, table_name);
  END LOOP;
END $$;

ALTER TABLE public.tax_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tax_invoice_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.return_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.return_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.return_inspections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settlement_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settlement_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reconciliation_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reconciliation_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.finance_journals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.finance_journal_lines ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tax_invoices, public.tax_invoice_items, public.return_requests, public.return_items,
  public.return_inspections, public.credit_notes, public.settlement_batches, public.settlement_transactions,
  public.reconciliation_runs, public.reconciliation_items, public.finance_journals, public.finance_journal_lines FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON public.tax_invoices, public.tax_invoice_items, public.return_requests, public.return_items, public.return_inspections, public.credit_notes, public.settlement_batches, public.settlement_transactions, public.reconciliation_runs, public.reconciliation_items, public.finance_journals, public.finance_journal_lines FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON public.tax_invoices, public.tax_invoice_items, public.return_requests, public.return_items, public.return_inspections, public.credit_notes, public.settlement_batches, public.settlement_transactions, public.reconciliation_runs, public.reconciliation_items, public.finance_journals, public.finance_journal_lines FROM authenticated;
  END IF;
END $$;
COMMENT ON TABLE public.tax_invoices IS 'Invoice seller/buyer and line-level tax snapshots; accountant must validate GST treatment.';
COMMENT ON TABLE public.finance_journal_lines IS 'Immutable double-entry journal lines; posting service must enforce total debits equal total credits.';
