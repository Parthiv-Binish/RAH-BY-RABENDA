-- Preserve the exact stock snapshot used for cycle-count variance approval.
-- A count may not overwrite stock movements that occurred after its snapshot.
ALTER TABLE public.stock_count_items
  ADD COLUMN IF NOT EXISTS snapshot_version bigint NOT NULL DEFAULT 0;
COMMENT ON COLUMN public.stock_count_items.snapshot_version IS
  'stock_balances.version captured when the count line was created; approval rejects stale snapshots.';

ALTER TABLE public.stock_counts ADD COLUMN IF NOT EXISTS submitted_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT;
COMMENT ON COLUMN public.stock_counts.submitted_by IS 'Staff member who submitted the physical count; approval must be performed by a different staff member.';

ALTER TABLE public.goods_receipts ADD COLUMN IF NOT EXISTS idempotency_key text;
ALTER TABLE public.goods_receipts ADD COLUMN IF NOT EXISTS request_hash text;
CREATE UNIQUE INDEX IF NOT EXISTS goods_receipts_idempotency_key_idx ON public.goods_receipts(idempotency_key) WHERE idempotency_key IS NOT NULL;
COMMENT ON COLUMN public.goods_receipts.request_hash IS 'Canonical request fingerprint used to reject idempotency-key reuse with a different receipt payload.';

ALTER TABLE public.stock_transfers ADD COLUMN IF NOT EXISTS idempotency_key text;
ALTER TABLE public.stock_transfers ADD COLUMN IF NOT EXISTS request_hash text;
CREATE UNIQUE INDEX IF NOT EXISTS stock_transfers_idempotency_key_idx ON public.stock_transfers(idempotency_key) WHERE idempotency_key IS NOT NULL;
ALTER TABLE public.stock_counts ADD COLUMN IF NOT EXISTS idempotency_key text;
ALTER TABLE public.stock_counts ADD COLUMN IF NOT EXISTS request_hash text;
CREATE UNIQUE INDEX IF NOT EXISTS stock_counts_idempotency_key_idx ON public.stock_counts(idempotency_key) WHERE idempotency_key IS NOT NULL;
ALTER TABLE public.purchase_orders ADD COLUMN IF NOT EXISTS idempotency_key text;
ALTER TABLE public.purchase_orders ADD COLUMN IF NOT EXISTS request_hash text;
CREATE UNIQUE INDEX IF NOT EXISTS purchase_orders_idempotency_key_idx ON public.purchase_orders(idempotency_key) WHERE idempotency_key IS NOT NULL;
