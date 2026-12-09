ALTER TABLE public.product_media
  ADD COLUMN IF NOT EXISTS content_type text,
  ADD COLUMN IF NOT EXISTS byte_size bigint,
  ADD COLUMN IF NOT EXISTS upload_status text NOT NULL DEFAULT 'UPLOADED',
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS uploaded_at timestamptz,
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

ALTER TABLE public.product_media
  ADD CONSTRAINT product_media_upload_status_check
  CHECK (upload_status IN ('PENDING','UPLOADED','FAILED','DELETED'));

ALTER TABLE public.product_media
  ADD CONSTRAINT product_media_byte_size_check
  CHECK (byte_size IS NULL OR byte_size BETWEEN 1 AND 10485760);

CREATE UNIQUE INDEX IF NOT EXISTS product_media_storage_key_unique_idx
  ON public.product_media(storage_key);
CREATE INDEX IF NOT EXISTS product_media_upload_status_idx
  ON public.product_media(product_id, upload_status, visibility);
