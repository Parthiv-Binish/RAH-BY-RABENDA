-- Bind a carrier quote to the exact cart price/tax/quantity snapshot used for declared value.
ALTER TABLE public.checkout_shipping_quotes
  ADD COLUMN IF NOT EXISTS cart_snapshot_hash text NOT NULL DEFAULT '';
ALTER TABLE public.checkout_shipping_quotes
  ADD CONSTRAINT checkout_shipping_quote_snapshot_hash_check
  CHECK (cart_snapshot_hash = '' OR cart_snapshot_hash ~ '^[0-9a-f]{64}$');
