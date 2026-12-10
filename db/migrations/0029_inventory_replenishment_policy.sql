BEGIN;

ALTER TABLE public.stock_balances
  ADD COLUMN IF NOT EXISTS reorder_point_qty integer,
  ADD COLUMN IF NOT EXISTS reorder_quantity integer;

ALTER TABLE public.stock_balances
  DROP CONSTRAINT IF EXISTS stock_balances_replenishment_policy_check;
ALTER TABLE public.stock_balances
  ADD CONSTRAINT stock_balances_replenishment_policy_check
  CHECK (
    (reorder_point_qty IS NULL AND reorder_quantity IS NULL)
    OR (reorder_point_qty IS NOT NULL AND reorder_point_qty >= 0
        AND reorder_quantity IS NOT NULL AND reorder_quantity > 0)
  );

CREATE INDEX IF NOT EXISTS stock_balances_replenishment_idx
  ON public.stock_balances (warehouse_id, available_qty)
  WHERE reorder_point_qty IS NOT NULL;

COMMENT ON COLUMN public.stock_balances.reorder_point_qty IS
  'Business-configured available-stock threshold; NULL means no replenishment alert policy.';
COMMENT ON COLUMN public.stock_balances.reorder_quantity IS
  'Business-configured suggested replenishment quantity; NULL when no policy is configured.';

COMMIT;
