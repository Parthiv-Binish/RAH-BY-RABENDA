-- Inventory is variant/SKU based, warehouse scoped and ledger driven.
CREATE TABLE IF NOT EXISTS public.stock_balances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  variant_id uuid NOT NULL REFERENCES public.product_variants(id) ON DELETE RESTRICT,
  warehouse_id uuid NOT NULL REFERENCES public.warehouses(id) ON DELETE RESTRICT,
  on_hand_qty integer NOT NULL DEFAULT 0 CHECK (on_hand_qty >= 0),
  reserved_qty integer NOT NULL DEFAULT 0 CHECK (reserved_qty >= 0),
  blocked_qty integer NOT NULL DEFAULT 0 CHECK (blocked_qty >= 0),
  available_qty integer GENERATED ALWAYS AS (on_hand_qty - reserved_qty - blocked_qty) STORED,
  version bigint NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(variant_id, warehouse_id),
  CHECK (reserved_qty + blocked_qty <= on_hand_qty)
);
CREATE INDEX IF NOT EXISTS stock_balances_warehouse_available_idx ON public.stock_balances(warehouse_id, available_qty);

CREATE TABLE IF NOT EXISTS public.stock_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  variant_id uuid NOT NULL REFERENCES public.product_variants(id) ON DELETE RESTRICT,
  warehouse_id uuid NOT NULL REFERENCES public.warehouses(id) ON DELETE RESTRICT,
  movement_type text NOT NULL CHECK (movement_type IN ('RECEIPT', 'SALE', 'RESERVE', 'RELEASE', 'RETURN', 'TRANSFER_IN', 'TRANSFER_OUT', 'ADJUSTMENT', 'WRITE_OFF', 'BLOCK', 'UNBLOCK')),
  quantity_delta integer NOT NULL DEFAULT 0,
  reserved_delta integer NOT NULL DEFAULT 0,
  blocked_delta integer NOT NULL DEFAULT 0,
  reference_type text,
  reference_id text,
  idempotency_key text NOT NULL UNIQUE,
  reason_code text,
  unit_cost_minor bigint CHECK (unit_cost_minor IS NULL OR unit_cost_minor >= 0),
  actor_id uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (quantity_delta <> 0 OR reserved_delta <> 0 OR blocked_delta <> 0)
);
CREATE INDEX IF NOT EXISTS stock_ledger_variant_created_idx ON public.stock_ledger(variant_id, warehouse_id, created_at DESC);
CREATE INDEX IF NOT EXISTS stock_ledger_reference_idx ON public.stock_ledger(reference_type, reference_id);

CREATE TABLE IF NOT EXISTS public.stock_reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  variant_id uuid NOT NULL REFERENCES public.product_variants(id) ON DELETE RESTRICT,
  warehouse_id uuid NOT NULL REFERENCES public.warehouses(id) ON DELETE RESTRICT,
  quantity integer NOT NULL CHECK (quantity > 0),
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'CONSUMED', 'RELEASED', 'EXPIRED')),
  idempotency_key text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  released_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status <> 'CONSUMED') OR consumed_at IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS stock_reservations_expiry_idx ON public.stock_reservations(expires_at) WHERE status = 'ACTIVE';
CREATE INDEX IF NOT EXISTS stock_reservations_order_idx ON public.stock_reservations(order_id, status);

CREATE TABLE IF NOT EXISTS public.stock_transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transfer_number text NOT NULL UNIQUE,
  source_warehouse_id uuid NOT NULL REFERENCES public.warehouses(id) ON DELETE RESTRICT,
  destination_warehouse_id uuid NOT NULL REFERENCES public.warehouses(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'APPROVED', 'IN_TRANSIT', 'RECEIVED', 'CANCELLED')),
  requested_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  approved_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (source_warehouse_id <> destination_warehouse_id)
);
CREATE TABLE IF NOT EXISTS public.stock_transfer_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transfer_id uuid NOT NULL REFERENCES public.stock_transfers(id) ON DELETE RESTRICT,
  variant_id uuid NOT NULL REFERENCES public.product_variants(id) ON DELETE RESTRICT,
  quantity integer NOT NULL CHECK (quantity > 0),
  received_quantity integer CHECK (received_quantity IS NULL OR received_quantity BETWEEN 0 AND quantity),
  UNIQUE(transfer_id, variant_id)
);

CREATE TABLE IF NOT EXISTS public.stock_counts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  warehouse_id uuid NOT NULL REFERENCES public.warehouses(id) ON DELETE RESTRICT,
  count_number text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'IN_PROGRESS', 'SUBMITTED', 'APPROVED', 'CANCELLED')),
  counted_at timestamptz,
  approved_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.stock_count_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  stock_count_id uuid NOT NULL REFERENCES public.stock_counts(id) ON DELETE RESTRICT,
  variant_id uuid NOT NULL REFERENCES public.product_variants(id) ON DELETE RESTRICT,
  system_qty integer NOT NULL CHECK (system_qty >= 0),
  counted_qty integer CHECK (counted_qty IS NULL OR counted_qty >= 0),
  variance_qty integer GENERATED ALWAYS AS (counted_qty - system_qty) STORED,
  reason_code text,
  UNIQUE(stock_count_id, variant_id)
);

CREATE OR REPLACE FUNCTION app_private.set_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;
DO $$ DECLARE table_name text; BEGIN
  FOREACH table_name IN ARRAY ARRAY['stock_balances','stock_transfers','stock_counts'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I_updated_at ON public.%I', table_name, table_name);
    EXECUTE format('CREATE TRIGGER %I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION app_private.set_updated_at()', table_name, table_name);
  END LOOP;
END $$;
CREATE OR REPLACE FUNCTION app_private.reject_stock_ledger_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Stock ledger is append-only' USING ERRCODE = '55000'; END; $$;
DROP TRIGGER IF EXISTS stock_ledger_immutable ON public.stock_ledger;
CREATE TRIGGER stock_ledger_immutable BEFORE UPDATE OR DELETE ON public.stock_ledger FOR EACH ROW EXECUTE FUNCTION app_private.reject_stock_ledger_mutation();

ALTER TABLE public.stock_balances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_transfers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_transfer_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_counts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_count_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.stock_balances, public.stock_ledger, public.stock_reservations, public.stock_transfers,
  public.stock_transfer_items, public.stock_counts, public.stock_count_items FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON public.stock_balances, public.stock_ledger, public.stock_reservations, public.stock_transfers, public.stock_transfer_items, public.stock_counts, public.stock_count_items FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON public.stock_balances, public.stock_ledger, public.stock_reservations, public.stock_transfers, public.stock_transfer_items, public.stock_counts, public.stock_count_items FROM authenticated;
  END IF;
END $$;
COMMENT ON TABLE public.stock_ledger IS 'Append-only inventory movement ledger; stock_balances is a transactionally maintained projection.';
COMMENT ON TABLE public.stock_reservations IS 'Time-limited order reservations; release or consume exactly once using idempotency keys.';
