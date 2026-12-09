CREATE TABLE IF NOT EXISTS public.catalogue_import_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  file_name text NOT NULL,
  status text NOT NULL DEFAULT 'VALIDATED' CHECK (status IN ('VALIDATED','HAS_ERRORS','COMMITTED')),
  created_by uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  committed_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  total_products integer NOT NULL DEFAULT 0 CHECK (total_products >= 0),
  valid_products integer NOT NULL DEFAULT 0 CHECK (valid_products >= 0),
  invalid_products integer NOT NULL DEFAULT 0 CHECK (invalid_products >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  committed_at timestamptz,
  CHECK (total_products = valid_products + invalid_products),
  CHECK ((status = 'COMMITTED' AND committed_by IS NOT NULL AND committed_at IS NOT NULL)
    OR status <> 'COMMITTED')
);
CREATE TABLE IF NOT EXISTS public.catalogue_import_rows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id uuid NOT NULL REFERENCES public.catalogue_import_jobs(id) ON DELETE RESTRICT,
  product_code text NOT NULL,
  first_csv_row integer NOT NULL CHECK (first_csv_row >= 2),
  payload jsonb NOT NULL,
  status text NOT NULL CHECK (status IN ('VALID','INVALID','IMPORTED')),
  errors jsonb NOT NULL DEFAULT '[]'::jsonb,
  product_id uuid REFERENCES public.products(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(job_id, product_code),
  UNIQUE(job_id, first_csv_row)
);
CREATE INDEX IF NOT EXISTS catalogue_import_jobs_creator_idx
  ON public.catalogue_import_jobs(created_by, created_at DESC);
CREATE INDEX IF NOT EXISTS catalogue_import_rows_job_status_idx
  ON public.catalogue_import_rows(job_id, status, first_csv_row);
ALTER TABLE public.catalogue_import_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.catalogue_import_rows ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.catalogue_import_jobs, public.catalogue_import_rows FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON public.catalogue_import_jobs, public.catalogue_import_rows FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON public.catalogue_import_jobs, public.catalogue_import_rows FROM authenticated;
  END IF;
END $$;
