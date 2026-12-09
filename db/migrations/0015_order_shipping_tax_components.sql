-- Keep merchandise and courier tax inclusion modes distinct in immutable order accounting.
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS shipping_tax_minor bigint NOT NULL DEFAULT 0 CHECK (shipping_tax_minor >= 0),
  ADD COLUMN IF NOT EXISTS shipping_tax_inclusive boolean NOT NULL DEFAULT false;

ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_total_matches_tax_mode_check;
ALTER TABLE public.orders
  ADD CONSTRAINT orders_tax_components_consistent_check CHECK (tax_minor >= shipping_tax_minor),
  ADD CONSTRAINT orders_total_matches_tax_modes_check
  CHECK (
    grand_total_minor = subtotal_minor - discount_minor
      + CASE WHEN prices_tax_inclusive THEN 0 ELSE tax_minor - shipping_tax_minor END
      + shipping_minor
      + CASE WHEN shipping_tax_inclusive THEN 0 ELSE shipping_tax_minor END
  );
COMMENT ON COLUMN public.orders.shipping_tax_minor IS 'GST amount on courier charge; included in tax_minor and handled separately from merchandise tax.';
COMMENT ON COLUMN public.orders.shipping_tax_inclusive IS 'True when courier quote amount already includes shipping GST.';
