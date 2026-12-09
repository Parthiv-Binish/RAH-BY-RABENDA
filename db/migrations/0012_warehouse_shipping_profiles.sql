-- Warehouse pickup location and dispatch contact used for carrier serviceability/quotes.
CREATE TABLE IF NOT EXISTS public.warehouse_shipping_profiles (
  warehouse_id uuid PRIMARY KEY REFERENCES public.warehouses(id) ON DELETE RESTRICT,
  pickup_post_office_id uuid NOT NULL REFERENCES public.post_offices(id) ON DELETE RESTRICT,
  address_line1 text NOT NULL,
  address_line2 text,
  contact_name text NOT NULL,
  contact_phone text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  updated_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
DROP TRIGGER IF EXISTS warehouse_shipping_profiles_updated_at ON public.warehouse_shipping_profiles;
CREATE TRIGGER warehouse_shipping_profiles_updated_at
  BEFORE UPDATE ON public.warehouse_shipping_profiles
  FOR EACH ROW EXECUTE FUNCTION app_private.set_updated_at();

ALTER TABLE public.warehouse_shipping_profiles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.warehouse_shipping_profiles FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON public.warehouse_shipping_profiles FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON public.warehouse_shipping_profiles FROM authenticated;
  END IF;
END $$;
COMMENT ON TABLE public.warehouse_shipping_profiles IS 'Warehouse pickup address and dispatch contact; used to request provider shipping quotes.';
