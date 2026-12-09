ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS updated_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS approved_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS approved_at timestamptz;

ALTER TABLE public.product_prices
  ADD COLUMN IF NOT EXISTS approved_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS approved_at timestamptz;

-- Existing production prices are grandfathered as approved; all new price rows require a second-person approval.
UPDATE public.product_prices SET approved_at = created_at WHERE approved_at IS NULL;
