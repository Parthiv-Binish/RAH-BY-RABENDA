-- Procurement, manufacturing, shipping and POS operations.
CREATE TABLE IF NOT EXISTS public.suppliers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_code text NOT NULL UNIQUE,
  legal_name text NOT NULL,
  gstin text,
  contact_name text,
  email text,
  phone text,
  address_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE', 'ON_HOLD')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.supplier_products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id uuid NOT NULL REFERENCES public.suppliers(id) ON DELETE RESTRICT,
  variant_id uuid NOT NULL REFERENCES public.product_variants(id) ON DELETE RESTRICT,
  supplier_sku text,
  cost_minor bigint NOT NULL CHECK (cost_minor >= 0),
  lead_days integer CHECK (lead_days IS NULL OR lead_days >= 0),
  active boolean NOT NULL DEFAULT true,
  UNIQUE(supplier_id, variant_id)
);
CREATE TABLE IF NOT EXISTS public.purchase_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  po_number text NOT NULL UNIQUE,
  supplier_id uuid NOT NULL REFERENCES public.suppliers(id) ON DELETE RESTRICT,
  warehouse_id uuid NOT NULL REFERENCES public.warehouses(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'SENT', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED')),
  ordered_at timestamptz,
  expected_at timestamptz,
  approved_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  created_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  currency char(3) NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  subtotal_minor bigint NOT NULL DEFAULT 0 CHECK (subtotal_minor >= 0),
  tax_minor bigint NOT NULL DEFAULT 0 CHECK (tax_minor >= 0),
  total_minor bigint NOT NULL DEFAULT 0 CHECK (total_minor >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.purchase_order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_order_id uuid NOT NULL REFERENCES public.purchase_orders(id) ON DELETE RESTRICT,
  variant_id uuid NOT NULL REFERENCES public.product_variants(id) ON DELETE RESTRICT,
  ordered_qty integer NOT NULL CHECK (ordered_qty > 0),
  received_qty integer NOT NULL DEFAULT 0 CHECK (received_qty >= 0 AND received_qty <= ordered_qty),
  unit_cost_minor bigint NOT NULL CHECK (unit_cost_minor >= 0),
  tax_minor bigint NOT NULL DEFAULT 0 CHECK (tax_minor >= 0),
  UNIQUE(purchase_order_id, variant_id)
);
CREATE TABLE IF NOT EXISTS public.goods_receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_number text NOT NULL UNIQUE,
  purchase_order_id uuid NOT NULL REFERENCES public.purchase_orders(id) ON DELETE RESTRICT,
  warehouse_id uuid NOT NULL REFERENCES public.warehouses(id) ON DELETE RESTRICT,
  received_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'RECEIVED', 'QC_PENDING', 'ACCEPTED', 'REJECTED', 'CANCELLED')),
  received_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.goods_receipt_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  goods_receipt_id uuid NOT NULL REFERENCES public.goods_receipts(id) ON DELETE RESTRICT,
  purchase_order_item_id uuid NOT NULL REFERENCES public.purchase_order_items(id) ON DELETE RESTRICT,
  received_qty integer NOT NULL CHECK (received_qty > 0),
  accepted_qty integer NOT NULL DEFAULT 0 CHECK (accepted_qty >= 0 AND accepted_qty <= received_qty),
  rejected_qty integer NOT NULL DEFAULT 0 CHECK (rejected_qty >= 0 AND rejected_qty <= received_qty),
  rejection_reason text,
  CHECK (accepted_qty + rejected_qty <= received_qty)
);
CREATE TABLE IF NOT EXISTS public.supplier_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id uuid NOT NULL REFERENCES public.suppliers(id) ON DELETE RESTRICT,
  purchase_order_id uuid REFERENCES public.purchase_orders(id) ON DELETE RESTRICT,
  invoice_number text NOT NULL,
  invoice_date date NOT NULL,
  due_date date,
  amount_minor bigint NOT NULL CHECK (amount_minor >= 0),
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'MATCHED', 'APPROVED', 'PART_PAID', 'PAID', 'DISPUTED')),
  document_storage_key text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(supplier_id, invoice_number)
);
CREATE TABLE IF NOT EXISTS public.supplier_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_invoice_id uuid NOT NULL REFERENCES public.supplier_invoices(id) ON DELETE RESTRICT,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  payment_reference text NOT NULL UNIQUE,
  paid_at timestamptz NOT NULL,
  created_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.materials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  material_code text NOT NULL UNIQUE,
  name text NOT NULL,
  unit_id uuid NOT NULL REFERENCES public.units_of_measure(id) ON DELETE RESTRICT,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.bills_of_materials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  version integer NOT NULL CHECK (version > 0),
  effective_from date NOT NULL,
  effective_to date,
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'ACTIVE', 'RETIRED')),
  created_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(product_id, version),
  CHECK (effective_to IS NULL OR effective_to >= effective_from)
);
CREATE TABLE IF NOT EXISTS public.bom_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bom_id uuid NOT NULL REFERENCES public.bills_of_materials(id) ON DELETE RESTRICT,
  material_id uuid NOT NULL REFERENCES public.materials(id) ON DELETE RESTRICT,
  quantity_per_unit numeric(18,4) NOT NULL CHECK (quantity_per_unit > 0),
  wastage_percent numeric(6,3) NOT NULL DEFAULT 0 CHECK (wastage_percent BETWEEN 0 AND 100),
  UNIQUE(bom_id, material_id)
);
CREATE TABLE IF NOT EXISTS public.production_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  production_number text NOT NULL UNIQUE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  bom_id uuid NOT NULL REFERENCES public.bills_of_materials(id) ON DELETE RESTRICT,
  warehouse_id uuid NOT NULL REFERENCES public.warehouses(id) ON DELETE RESTRICT,
  planned_qty integer NOT NULL CHECK (planned_qty > 0),
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'APPROVED', 'MATERIAL_RESERVED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED')),
  planned_start date,
  planned_end date,
  created_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.production_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  production_order_id uuid NOT NULL REFERENCES public.production_orders(id) ON DELETE RESTRICT,
  batch_code text NOT NULL UNIQUE,
  produced_qty integer NOT NULL DEFAULT 0 CHECK (produced_qty >= 0),
  accepted_qty integer NOT NULL DEFAULT 0 CHECK (accepted_qty >= 0),
  rejected_qty integer NOT NULL DEFAULT 0 CHECK (rejected_qty >= 0),
  status text NOT NULL DEFAULT 'IN_PROGRESS' CHECK (status IN ('IN_PROGRESS', 'QC_PENDING', 'ACCEPTED', 'REJECTED')),
  completed_at timestamptz,
  CHECK (accepted_qty + rejected_qty <= produced_qty)
);
CREATE TABLE IF NOT EXISTS public.quality_checks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_type text NOT NULL CHECK (reference_type IN ('GOODS_RECEIPT', 'PRODUCTION_BATCH', 'RETURN')),
  reference_id uuid NOT NULL,
  inspector_id uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  result text NOT NULL CHECK (result IN ('PENDING', 'PASS', 'FAIL', 'CONDITIONAL')),
  measurements jsonb NOT NULL DEFAULT '{}'::jsonb,
  notes text,
  checked_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.shipments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shipment_number text NOT NULL UNIQUE,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  courier_code text,
  provider_shipment_id text,
  tracking_number text,
  label_storage_key text,
  status text NOT NULL DEFAULT 'CREATED' CHECK (status IN ('CREATED', 'PICKUP_SCHEDULED', 'PICKED_UP', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED', 'DELIVERY_FAILED', 'RTO_INITIATED', 'RTO_RECEIVED', 'CANCELLED')),
  shipped_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(courier_code, provider_shipment_id)
);
CREATE INDEX IF NOT EXISTS shipments_order_idx ON public.shipments(order_id, created_at);
CREATE TABLE IF NOT EXISTS public.shipment_items (
  shipment_id uuid NOT NULL REFERENCES public.shipments(id) ON DELETE RESTRICT,
  order_item_id uuid NOT NULL REFERENCES public.order_items(id) ON DELETE RESTRICT,
  quantity integer NOT NULL CHECK (quantity > 0),
  PRIMARY KEY(shipment_id, order_item_id)
);
CREATE TABLE IF NOT EXISTS public.shipment_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shipment_id uuid NOT NULL REFERENCES public.shipments(id) ON DELETE RESTRICT,
  event_type text NOT NULL,
  event_time timestamptz NOT NULL,
  location text,
  description text,
  provider_event_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS shipment_events_shipment_idx ON public.shipment_events(shipment_id, event_time DESC);

CREATE TABLE IF NOT EXISTS public.pos_terminals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE RESTRICT,
  terminal_code text NOT NULL,
  name text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(store_id, terminal_code)
);
CREATE TABLE IF NOT EXISTS public.pos_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  terminal_id uuid NOT NULL REFERENCES public.pos_terminals(id) ON DELETE RESTRICT,
  cashier_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'CLOSED', 'RECONCILIATION_REQUIRED')),
  opening_cash_minor bigint NOT NULL DEFAULT 0 CHECK (opening_cash_minor >= 0),
  expected_cash_minor bigint,
  counted_cash_minor bigint,
  variance_minor bigint,
  opened_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz,
  CHECK (closed_at IS NULL OR closed_at >= opened_at)
);
CREATE UNIQUE INDEX IF NOT EXISTS pos_one_open_session_per_terminal_idx ON public.pos_sessions(terminal_id) WHERE status = 'OPEN';
CREATE TABLE IF NOT EXISTS public.pos_sale_tenders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  session_id uuid NOT NULL REFERENCES public.pos_sessions(id) ON DELETE RESTRICT,
  tender_type text NOT NULL CHECK (tender_type IN ('CASH', 'CARD', 'UPI', 'RAZORPAY', 'GIFT_CARD')),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  payment_transaction_id uuid REFERENCES public.payment_transactions(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.pos_cash_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.pos_sessions(id) ON DELETE RESTRICT,
  movement_type text NOT NULL CHECK (movement_type IN ('OPENING', 'SALE', 'REFUND', 'PAID_IN', 'PAID_OUT', 'CLOSING')),
  amount_minor bigint NOT NULL,
  reference_type text,
  reference_id text,
  reason text,
  created_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION app_private.set_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;
DO $$ DECLARE table_name text; BEGIN
  FOREACH table_name IN ARRAY ARRAY['suppliers','purchase_orders','production_orders','shipments'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I_updated_at ON public.%I', table_name, table_name);
    EXECUTE format('CREATE TRIGGER %I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION app_private.set_updated_at()', table_name, table_name);
  END LOOP;
END $$;

ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supplier_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.goods_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.goods_receipt_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supplier_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supplier_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bills_of_materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bom_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.production_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.production_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quality_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shipments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shipment_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shipment_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pos_terminals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pos_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pos_sale_tenders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pos_cash_movements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.suppliers, public.supplier_products, public.purchase_orders, public.purchase_order_items,
  public.goods_receipts, public.goods_receipt_items, public.supplier_invoices, public.supplier_payments,
  public.materials, public.bills_of_materials, public.bom_items, public.production_orders,
  public.production_batches, public.quality_checks, public.shipments, public.shipment_items,
  public.shipment_events, public.pos_terminals, public.pos_sessions, public.pos_sale_tenders,
  public.pos_cash_movements FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON public.suppliers, public.supplier_products, public.purchase_orders, public.purchase_order_items, public.goods_receipts, public.goods_receipt_items, public.supplier_invoices, public.supplier_payments, public.materials, public.bills_of_materials, public.bom_items, public.production_orders, public.production_batches, public.quality_checks, public.shipments, public.shipment_items, public.shipment_events, public.pos_terminals, public.pos_sessions, public.pos_sale_tenders, public.pos_cash_movements FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON public.suppliers, public.supplier_products, public.purchase_orders, public.purchase_order_items, public.goods_receipts, public.goods_receipt_items, public.supplier_invoices, public.supplier_payments, public.materials, public.bills_of_materials, public.bom_items, public.production_orders, public.production_batches, public.quality_checks, public.shipments, public.shipment_items, public.shipment_events, public.pos_terminals, public.pos_sessions, public.pos_sale_tenders, public.pos_cash_movements FROM authenticated;
  END IF;
END $$;
COMMENT ON TABLE public.shipments IS 'Supports multiple partial shipments per order.';
COMMENT ON TABLE public.pos_sessions IS 'Cashier shift open/close and cash variance reconciliation.';
