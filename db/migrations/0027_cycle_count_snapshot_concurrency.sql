-- Preserve the exact stock snapshot used for cycle-count variance approval.
-- A count may not overwrite stock movements that occurred after its snapshot.
ALTER TABLE public.stock_count_items
  ADD COLUMN IF NOT EXISTS snapshot_version bigint NOT NULL DEFAULT 0;
COMMENT ON COLUMN public.stock_count_items.snapshot_version IS
  'stock_balances.version captured when the count line was created; approval rejects stale snapshots.';

ALTER TABLE public.stock_counts ADD COLUMN IF NOT EXISTS submitted_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT;
COMMENT ON COLUMN public.stock_counts.submitted_by IS 'Staff member who submitted the physical count; approval must be performed by a different staff member.';
