ALTER TABLE public.product_media
  ADD COLUMN IF NOT EXISTS object_deleted_at timestamptz;

CREATE INDEX IF NOT EXISTS product_media_cleanup_idx
  ON public.product_media(upload_status, created_at)
  WHERE object_deleted_at IS NULL;
