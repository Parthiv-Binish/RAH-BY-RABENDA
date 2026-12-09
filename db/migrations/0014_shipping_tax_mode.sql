-- Shipping provider charges can have a tax-inclusion treatment distinct from merchandise prices.
ALTER TABLE public.checkout_pricing_policies
  ADD COLUMN IF NOT EXISTS shipping_tax_mode text;
ALTER TABLE public.checkout_pricing_policies
  ADD CONSTRAINT checkout_pricing_shipping_tax_mode_check
  CHECK (shipping_tax_mode IS NULL OR shipping_tax_mode IN ('INCLUSIVE','EXCLUSIVE'));
ALTER TABLE public.checkout_pricing_policies
  ADD CONSTRAINT checkout_pricing_active_shipping_tax_mode_check
  CHECK (status <> 'ACTIVE' OR shipping_tax_mode IS NOT NULL);
COMMENT ON COLUMN public.checkout_pricing_policies.shipping_tax_mode IS 'Finance-approved interpretation of courier quote amounts; null draft policies cannot be activated.';
