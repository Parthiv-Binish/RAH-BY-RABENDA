ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS updated_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS approved_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS approved_at timestamptz;

ALTER TABLE public.product_prices
  ADD COLUMN IF NOT EXISTS approved_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS approved_at timestamptz;


-- Recover maker attribution for records created before these columns existed.
UPDATE public.products p
SET created_by = (
  SELECT a.actor_id FROM public.audit_logs a
  WHERE a.entity_type = 'PRODUCT' AND a.entity_id = p.id::text AND a.action = 'PRODUCT_CREATED'
    AND a.actor_id IS NOT NULL
  ORDER BY a.created_at ASC LIMIT 1
)
WHERE p.created_by IS NULL
  AND EXISTS (SELECT 1 FROM public.audit_logs a WHERE a.entity_type = 'PRODUCT'
    AND a.entity_id = p.id::text AND a.action = 'PRODUCT_CREATED' AND a.actor_id IS NOT NULL);

UPDATE public.products p
SET updated_by = (
  SELECT a.actor_id FROM public.audit_logs a
  WHERE a.entity_type = 'PRODUCT' AND a.entity_id = p.id::text AND a.action = 'PRODUCT_UPDATED'
    AND a.actor_id IS NOT NULL
  ORDER BY a.created_at DESC LIMIT 1
)
WHERE p.updated_by IS NULL
  AND EXISTS (SELECT 1 FROM public.audit_logs a WHERE a.entity_type = 'PRODUCT'
    AND a.entity_id = p.id::text AND a.action = 'PRODUCT_UPDATED' AND a.actor_id IS NOT NULL);

-- Existing production prices are grandfathered as approved; all new price rows require a second-person approval.
UPDATE public.product_prices SET approved_at = created_at WHERE approved_at IS NULL;
