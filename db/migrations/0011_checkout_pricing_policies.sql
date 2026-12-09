-- Finance-controlled checkout tax policy. No policy is seeded or activated by default.
CREATE TABLE IF NOT EXISTS public.checkout_pricing_policies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  seller_gstin char(15) NOT NULL CHECK (seller_gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'),
  seller_state_id uuid NOT NULL REFERENCES public.states(id) ON DELETE RESTRICT,
  price_tax_mode text NOT NULL CHECK (price_tax_mode IN ('INCLUSIVE', 'EXCLUSIVE')),
  shipping_tax_category_id uuid NOT NULL REFERENCES public.tax_categories(id) ON DELETE RESTRICT,
  effective_from date NOT NULL,
  effective_to date,
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'ACTIVE', 'RETIRED')),
  created_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  activated_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  activated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (effective_to IS NULL OR effective_to >= effective_from),
  CHECK ((status <> 'ACTIVE') OR (activated_by IS NOT NULL AND activated_at IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS checkout_pricing_one_active_idx
  ON public.checkout_pricing_policies(status) WHERE status = 'ACTIVE';
CREATE INDEX IF NOT EXISTS checkout_pricing_effective_idx
  ON public.checkout_pricing_policies(effective_from, effective_to, status);

DROP TRIGGER IF EXISTS checkout_pricing_policies_updated_at ON public.checkout_pricing_policies;
CREATE TRIGGER checkout_pricing_policies_updated_at
  BEFORE UPDATE ON public.checkout_pricing_policies
  FOR EACH ROW EXECUTE FUNCTION app_private.set_updated_at();

ALTER TABLE public.checkout_pricing_policies ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.checkout_pricing_policies FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON public.checkout_pricing_policies FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON public.checkout_pricing_policies FROM authenticated;
  END IF;
END $$;
COMMENT ON TABLE public.checkout_pricing_policies IS 'Finance-approved seller GST registration and checkout tax-inclusion policy. No active policy means checkout cannot be priced.';
