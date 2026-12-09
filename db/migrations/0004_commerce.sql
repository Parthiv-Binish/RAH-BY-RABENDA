-- Commerce schema: customer addresses, carts, immutable order snapshots and payment events.
CREATE TABLE IF NOT EXISTS public.customer_addresses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  address_type text NOT NULL DEFAULT 'HOME' CHECK (address_type IN ('HOME', 'WORK', 'OTHER')),
  recipient_name text NOT NULL,
  phone text NOT NULL,
  line1 text NOT NULL,
  line2 text,
  landmark text,
  postal_code_id uuid NOT NULL REFERENCES public.postal_codes(id) ON DELETE RESTRICT,
  post_office_id uuid REFERENCES public.post_offices(id) ON DELETE RESTRICT,
  locality_snapshot text NOT NULL,
  city_snapshot text NOT NULL,
  district_snapshot text NOT NULL,
  state_snapshot text NOT NULL,
  country_id uuid NOT NULL REFERENCES public.countries(id) ON DELETE RESTRICT,
  is_default_shipping boolean NOT NULL DEFAULT false,
  is_default_billing boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS customer_addresses_customer_idx ON public.customer_addresses(customer_id, status);
CREATE UNIQUE INDEX IF NOT EXISTS customer_default_shipping_idx ON public.customer_addresses(customer_id) WHERE is_default_shipping = true AND status = 'ACTIVE';
CREATE UNIQUE INDEX IF NOT EXISTS customer_default_billing_idx ON public.customer_addresses(customer_id) WHERE is_default_billing = true AND status = 'ACTIVE';

CREATE TABLE IF NOT EXISTS public.carts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  guest_token_hash text,
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'CONVERTED', 'ABANDONED', 'EXPIRED')),
  currency char(3) NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '30 days'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((customer_id IS NOT NULL AND guest_token_hash IS NULL) OR (customer_id IS NULL AND guest_token_hash IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS carts_one_active_customer_idx ON public.carts(customer_id) WHERE status = 'ACTIVE' AND customer_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS carts_guest_token_idx ON public.carts(guest_token_hash) WHERE status = 'ACTIVE' AND guest_token_hash IS NOT NULL;
CREATE TABLE IF NOT EXISTS public.cart_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cart_id uuid NOT NULL REFERENCES public.carts(id) ON DELETE RESTRICT,
  variant_id uuid NOT NULL REFERENCES public.product_variants(id) ON DELETE RESTRICT,
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 10),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(cart_id, variant_id)
);
CREATE INDEX IF NOT EXISTS cart_items_cart_idx ON public.cart_items(cart_id);

CREATE TABLE IF NOT EXISTS public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number text NOT NULL UNIQUE,
  customer_id uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  channel text NOT NULL DEFAULT 'WEB' CHECK (channel IN ('WEB', 'POS', 'INSTAGRAM', 'WHATSAPP', 'STAFF_ASSISTED')),
  order_status text NOT NULL DEFAULT 'PLACED' CHECK (order_status IN ('PLACED', 'CONFIRMED', 'PROCESSING', 'PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'ON_HOLD', 'CANCEL_REQUESTED', 'CANCELLED', 'DELIVERY_FAILED', 'RTO_INITIATED', 'RTO_RECEIVED')),
  payment_status text NOT NULL DEFAULT 'PENDING' CHECK (payment_status IN ('PENDING', 'AUTHORIZED', 'CAPTURED', 'FAILED', 'PARTIALLY_REFUNDED', 'REFUNDED', 'DISPUTED')),
  fulfilment_status text NOT NULL DEFAULT 'UNFULFILLED' CHECK (fulfilment_status IN ('UNFULFILLED', 'PARTIALLY_FULFILLED', 'FULFILLED', 'RETURNED')),
  currency char(3) NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  subtotal_minor bigint NOT NULL CHECK (subtotal_minor >= 0),
  discount_minor bigint NOT NULL DEFAULT 0 CHECK (discount_minor >= 0),
  tax_minor bigint NOT NULL DEFAULT 0 CHECK (tax_minor >= 0),
  shipping_minor bigint NOT NULL DEFAULT 0 CHECK (shipping_minor >= 0),
  grand_total_minor bigint NOT NULL CHECK (grand_total_minor >= 0),
  customer_note text,
  idempotency_key text NOT NULL UNIQUE,
  placed_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (grand_total_minor = subtotal_minor - discount_minor + tax_minor + shipping_minor)
);
CREATE INDEX IF NOT EXISTS orders_customer_created_idx ON public.orders(customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS orders_status_created_idx ON public.orders(order_status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  product_id uuid REFERENCES public.products(id) ON DELETE RESTRICT,
  variant_id uuid REFERENCES public.product_variants(id) ON DELETE RESTRICT,
  sku_snapshot text NOT NULL,
  product_name_snapshot text NOT NULL,
  variant_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  quantity integer NOT NULL CHECK (quantity > 0),
  unit_price_minor bigint NOT NULL CHECK (unit_price_minor >= 0),
  discount_minor bigint NOT NULL DEFAULT 0 CHECK (discount_minor >= 0),
  tax_minor bigint NOT NULL DEFAULT 0 CHECK (tax_minor >= 0),
  line_total_minor bigint NOT NULL CHECK (line_total_minor >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS order_items_order_idx ON public.order_items(order_id);

CREATE TABLE IF NOT EXISTS public.order_address_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  address_kind text NOT NULL CHECK (address_kind IN ('BILLING', 'SHIPPING')),
  address_snapshot jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(order_id, address_kind)
);

CREATE TABLE IF NOT EXISTS public.order_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  event_type text NOT NULL,
  from_status text,
  to_status text,
  actor_id uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  note text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS order_events_order_created_idx ON public.order_events(order_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.payment_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  provider text NOT NULL CHECK (provider IN ('RAZORPAY', 'COD', 'MANUAL')),
  provider_order_id text,
  provider_payment_id text,
  provider_refund_id text,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency char(3) NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  status text NOT NULL DEFAULT 'CREATED' CHECK (status IN ('CREATED', 'PENDING', 'AUTHORIZED', 'CAPTURED', 'FAILED', 'CANCELLED', 'REFUND_PENDING', 'PARTIALLY_REFUNDED', 'REFUNDED', 'DISPUTED')),
  idempotency_key text NOT NULL UNIQUE,
  failure_code text,
  failure_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(provider, provider_order_id),
  UNIQUE(provider, provider_payment_id)
);
CREATE INDEX IF NOT EXISTS payment_transactions_order_idx ON public.payment_transactions(order_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.payment_webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL,
  provider_event_id text NOT NULL,
  event_type text NOT NULL,
  entity_id text,
  amount_minor bigint,
  payment_status text,
  signature_verified boolean NOT NULL,
  processing_status text NOT NULL DEFAULT 'RECEIVED' CHECK (processing_status IN ('RECEIVED', 'PROCESSED', 'IGNORED', 'FAILED')),
  error_code text,
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  UNIQUE(provider, provider_event_id)
);
CREATE INDEX IF NOT EXISTS payment_webhook_pending_idx ON public.payment_webhook_events(processing_status, received_at);

CREATE TABLE IF NOT EXISTS public.refund_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  payment_transaction_id uuid NOT NULL REFERENCES public.payment_transactions(id) ON DELETE RESTRICT,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  reason_code text NOT NULL,
  customer_note text,
  status text NOT NULL DEFAULT 'REQUESTED' CHECK (status IN ('REQUESTED', 'APPROVED', 'REJECTED', 'PROCESSING', 'SUCCEEDED', 'FAILED')),
  requested_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  approved_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  idempotency_key text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.idempotency_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope text NOT NULL,
  idempotency_key text NOT NULL,
  request_hash text NOT NULL,
  response_status integer,
  response_body jsonb,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(scope, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idempotency_expiry_idx ON public.idempotency_records(expires_at);

CREATE OR REPLACE FUNCTION app_private.set_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;
DO $$ DECLARE table_name text; BEGIN
  FOREACH table_name IN ARRAY ARRAY['customer_addresses','carts','cart_items','orders','payment_transactions','refund_requests'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I_updated_at ON public.%I', table_name, table_name);
    EXECUTE format('CREATE TRIGGER %I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION app_private.set_updated_at()', table_name, table_name);
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION app_private.reject_immutable_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Records in % are immutable', TG_TABLE_NAME USING ERRCODE = '55000'; END; $$;
DO $$ DECLARE table_name text; BEGIN
  FOREACH table_name IN ARRAY ARRAY['order_items','order_address_snapshots','order_events','payment_webhook_events'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I_immutable ON public.%I', table_name, table_name);
    EXECUTE format('CREATE TRIGGER %I_immutable BEFORE UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION app_private.reject_immutable_mutation()', table_name, table_name);
  END LOOP;
END $$;

ALTER TABLE public.customer_addresses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.carts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cart_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_address_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.refund_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.idempotency_records ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.customer_addresses, public.carts, public.cart_items, public.orders, public.order_items,
  public.order_address_snapshots, public.order_events, public.payment_transactions, public.payment_webhook_events,
  public.refund_requests, public.idempotency_records FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON public.customer_addresses, public.carts, public.cart_items, public.orders, public.order_items, public.order_address_snapshots, public.order_events, public.payment_transactions, public.payment_webhook_events, public.refund_requests, public.idempotency_records FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON public.customer_addresses, public.carts, public.cart_items, public.orders, public.order_items, public.order_address_snapshots, public.order_events, public.payment_transactions, public.payment_webhook_events, public.refund_requests, public.idempotency_records FROM authenticated;
  END IF;
END $$;

COMMENT ON TABLE public.order_items IS 'Immutable purchase-time product, SKU, quantity, price, discount and tax snapshots.';
COMMENT ON TABLE public.order_address_snapshots IS 'Immutable address snapshots; later address-book edits must not change placed orders.';
COMMENT ON TABLE public.payment_webhook_events IS 'Deduplicated minimal provider event metadata; do not persist full raw cardholder/payment payloads.';
COMMENT ON TABLE public.idempotency_records IS 'Server-side request idempotency ledger for checkout, payment and refund operations.';
