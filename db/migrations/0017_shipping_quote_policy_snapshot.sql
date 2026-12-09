-- Persist the finance policy version and tax modes used when a shipping quote was issued.
ALTER TABLE public.checkout_shipping_quotes
  ADD COLUMN IF NOT EXISTS pricing_policy_id uuid REFERENCES public.checkout_pricing_policies(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS price_tax_mode text,
  ADD COLUMN IF NOT EXISTS shipping_tax_mode text;

ALTER TABLE public.checkout_shipping_quotes
  ADD CONSTRAINT checkout_shipping_quote_price_tax_mode_check
  CHECK (price_tax_mode IS NULL OR price_tax_mode IN ('INCLUSIVE','EXCLUSIVE')),
  ADD CONSTRAINT checkout_shipping_quote_shipping_tax_mode_check
  CHECK (shipping_tax_mode IS NULL OR shipping_tax_mode IN ('INCLUSIVE','EXCLUSIVE'));
