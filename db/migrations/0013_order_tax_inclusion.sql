-- Store whether the catalogue price already includes GST; order grand-total constraints differ by mode.
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS prices_tax_inclusive boolean NOT NULL DEFAULT false;

DO $$
DECLARE existing_constraint text;
BEGIN
  FOR existing_constraint IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.orders'::regclass AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%grand_total_minor =%'
  LOOP
    EXECUTE format('ALTER TABLE public.orders DROP CONSTRAINT %I', existing_constraint);
  END LOOP;
END $$;

ALTER TABLE public.orders
  ADD CONSTRAINT orders_total_matches_tax_mode_check
  CHECK (
    grand_total_minor = subtotal_minor - discount_minor
      + CASE WHEN prices_tax_inclusive THEN 0 ELSE tax_minor END
      + shipping_minor
  );

COMMENT ON COLUMN public.orders.prices_tax_inclusive IS 'True when the saved unit prices already include GST; tax_minor is informational and must not be added twice to the grand total.';
