-- Catalogue separates products from sellable SKU variants and effective-dated prices.
CREATE TABLE IF NOT EXISTS public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_code text NOT NULL UNIQUE,
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  description text,
  brand_id uuid REFERENCES public.brands(id) ON DELETE RESTRICT,
  tax_category_id uuid REFERENCES public.tax_categories(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'IN_REVIEW', 'ACTIVE', 'ARCHIVED')),
  source_strategy text NOT NULL DEFAULT 'SUPPLIER_PURCHASE' CHECK (source_strategy IN ('OWN_PRODUCTION', 'SUPPLIER_PURCHASE', 'MIXED')),
  seo_title text,
  seo_description text,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS products_status_created_idx ON public.products(status, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS products_name_search_idx ON public.products USING gin (to_tsvector('simple', coalesce(name,'') || ' ' || coalesce(product_code,'')));

CREATE TABLE IF NOT EXISTS public.product_category_map (
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  category_id uuid NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT,
  is_primary boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(product_id, category_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS product_one_primary_category_idx ON public.product_category_map(product_id) WHERE is_primary = true;
CREATE INDEX IF NOT EXISTS product_category_category_idx ON public.product_category_map(category_id, product_id);

CREATE TABLE IF NOT EXISTS public.product_attribute_values (
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  attribute_id uuid NOT NULL REFERENCES public.attribute_definitions(id) ON DELETE RESTRICT,
  attribute_value_id uuid REFERENCES public.attribute_values(id) ON DELETE RESTRICT,
  value_text text,
  value_number numeric(18,4),
  value_boolean boolean,
  value_date date,
  PRIMARY KEY(product_id, attribute_id),
  CHECK (num_nonnulls(attribute_value_id, value_text, value_number, value_boolean, value_date) = 1)
);

CREATE TABLE IF NOT EXISTS public.product_variants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  sku text NOT NULL UNIQUE,
  barcode text,
  variant_name text,
  weight_g integer CHECK (weight_g IS NULL OR weight_g > 0),
  dimensions_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'ACTIVE', 'DISCONTINUED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS product_variants_barcode_unique_idx ON public.product_variants(barcode) WHERE barcode IS NOT NULL;
CREATE INDEX IF NOT EXISTS product_variants_product_idx ON public.product_variants(product_id, status);

CREATE TABLE IF NOT EXISTS public.variant_attribute_values (
  variant_id uuid NOT NULL REFERENCES public.product_variants(id) ON DELETE RESTRICT,
  attribute_id uuid NOT NULL REFERENCES public.attribute_definitions(id) ON DELETE RESTRICT,
  attribute_value_id uuid REFERENCES public.attribute_values(id) ON DELETE RESTRICT,
  value_text text,
  value_number numeric(18,4),
  value_boolean boolean,
  value_date date,
  PRIMARY KEY(variant_id, attribute_id),
  CHECK (num_nonnulls(attribute_value_id, value_text, value_number, value_boolean, value_date) = 1)
);

CREATE TABLE IF NOT EXISTS public.product_prices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  variant_id uuid NOT NULL REFERENCES public.product_variants(id) ON DELETE RESTRICT,
  currency char(3) NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  compare_at_minor bigint CHECK (compare_at_minor IS NULL OR compare_at_minor >= amount_minor),
  effective_from timestamptz NOT NULL DEFAULT now(),
  effective_to timestamptz,
  created_by uuid REFERENCES public.app_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (effective_to IS NULL OR effective_to > effective_from)
);
CREATE INDEX IF NOT EXISTS product_prices_current_idx ON public.product_prices(variant_id, effective_from DESC) WHERE effective_to IS NULL;

CREATE TABLE IF NOT EXISTS public.product_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  variant_id uuid REFERENCES public.product_variants(id) ON DELETE RESTRICT,
  storage_key text NOT NULL,
  media_type text NOT NULL CHECK (media_type IN ('IMAGE', 'VIDEO')),
  alt_text text NOT NULL,
  visibility text NOT NULL DEFAULT 'PRIVATE' CHECK (visibility IN ('PRIVATE', 'PUBLIC')),
  focal_point jsonb NOT NULL DEFAULT '{}'::jsonb,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS product_media_product_idx ON public.product_media(product_id, sort_order);

CREATE TABLE IF NOT EXISTS public.collections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  description text,
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'ACTIVE', 'ARCHIVED')),
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at)
);
CREATE TABLE IF NOT EXISTS public.collection_products (
  collection_id uuid NOT NULL REFERENCES public.collections(id) ON DELETE RESTRICT,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  sort_order integer NOT NULL DEFAULT 0,
  PRIMARY KEY(collection_id, product_id)
);

CREATE OR REPLACE FUNCTION app_private.set_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;
DO $$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['products','product_variants','collections'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I_updated_at ON public.%I', table_name, table_name);
    EXECUTE format('CREATE TRIGGER %I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION app_private.set_updated_at()', table_name, table_name);
  END LOOP;
END $$;

ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_category_map ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_attribute_values ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.variant_attribute_values ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.collection_products ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.products, public.product_category_map, public.product_attribute_values,
  public.product_variants, public.variant_attribute_values, public.product_prices,
  public.product_media, public.collections, public.collection_products FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON public.products, public.product_category_map, public.product_attribute_values, public.product_variants, public.variant_attribute_values, public.product_prices, public.product_media, public.collections, public.collection_products FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON public.products, public.product_category_map, public.product_attribute_values, public.product_variants, public.variant_attribute_values, public.product_prices, public.product_media, public.collections, public.collection_products FROM authenticated;
  END IF;
END $$;

COMMENT ON TABLE public.product_variants IS 'Sellable SKU identity; stock and order items reference variants, not product records.';
COMMENT ON TABLE public.product_prices IS 'Effective-dated price history in integer INR paise; do not rewrite historical prices.';
COMMENT ON TABLE public.product_media IS 'Object storage keys only; public URLs or signed URLs are issued by the media service.';
