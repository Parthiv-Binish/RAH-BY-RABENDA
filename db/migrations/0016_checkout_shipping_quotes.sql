-- Server-owned shipping quote snapshots; customers cannot submit a shipping amount.
CREATE TABLE IF NOT EXISTS public.checkout_shipping_quotes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  cart_id uuid NOT NULL REFERENCES public.carts(id) ON DELETE RESTRICT,
  warehouse_id uuid NOT NULL REFERENCES public.warehouses(id) ON DELETE RESTRICT,
  provider text NOT NULL,
  provider_quote_reference text,
  service_code text NOT NULL,
  pickup_postal_code char(6) NOT NULL,
  delivery_postal_code char(6) NOT NULL,
  weight_grams integer NOT NULL CHECK (weight_grams > 0),
  declared_value_minor bigint NOT NULL CHECK (declared_value_minor >= 0),
  shipping_minor bigint NOT NULL CHECK (shipping_minor >= 0),
  shipping_tax_minor bigint NOT NULL CHECK (shipping_tax_minor >= 0),
  shipping_tax_inclusive boolean NOT NULL,
  shipping_tax_category_id uuid NOT NULL REFERENCES public.tax_categories(id) ON DELETE RESTRICT,
  gst_rate numeric(5,2) NOT NULL CHECK (gst_rate BETWEEN 0 AND 100),
  taxable_minor bigint NOT NULL CHECK (taxable_minor >= 0),
  cgst_minor bigint NOT NULL DEFAULT 0 CHECK (cgst_minor >= 0),
  sgst_minor bigint NOT NULL DEFAULT 0 CHECK (sgst_minor >= 0),
  igst_minor bigint NOT NULL DEFAULT 0 CHECK (igst_minor >= 0),
  currency char(3) NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  expires_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','USED','EXPIRED','CANCELLED')),
  order_id uuid REFERENCES public.orders(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (cgst_minor + sgst_minor + igst_minor = shipping_tax_minor),
  CHECK ((status = 'USED') = (order_id IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS checkout_shipping_quote_provider_ref_idx
  ON public.checkout_shipping_quotes(provider, provider_quote_reference)
  WHERE provider_quote_reference IS NOT NULL;
CREATE INDEX IF NOT EXISTS checkout_shipping_quote_customer_idx
  ON public.checkout_shipping_quotes(customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS checkout_shipping_quote_expiry_idx
  ON public.checkout_shipping_quotes(expires_at) WHERE status = 'ACTIVE';

ALTER TABLE public.checkout_shipping_quotes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.checkout_shipping_quotes FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON public.checkout_shipping_quotes FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON public.checkout_shipping_quotes FROM authenticated;
  END IF;
END $$;
COMMENT ON TABLE public.checkout_shipping_quotes IS 'Server-verified courier rate and shipping GST snapshot; customer checkout must reference this quote ID.';
