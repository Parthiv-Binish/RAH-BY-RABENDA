# GST calculation and checkout preview

The checkout preflight uses `apps/api/src/modules/checkout-pricing/gst.ts` to calculate standard GST with integer paise arithmetic.

- Supports finance-configured tax-inclusive and tax-exclusive catalogue prices.
- Extracts the taxable base from inclusive prices or adds tax to exclusive prices.
- Uses the configured GST rate on the effective product tax category.
- Uses the seller registration state from the active finance policy and the saved shipping address state to choose intra-state CGST+SGST or inter-state IGST.
- Rounds using integer arithmetic and preserves every paise across the split.
- Tests cover inclusive/exclusive pricing, intra/inter-state treatment, rounding and invalid inputs.

Checkout preflight now returns line-level taxable amount, tax, CGST, SGST, IGST and gross values, plus a pre-shipping amount where possible.

## Explicit limitations
- This is a standard-rate calculator only. Cess, exemptions, reverse charge, special schemes, discounts, credit notes, and complex supply classifications require separate approved rules.
- The shipping GST category is configured in the finance policy, but shipping tax is not calculated until a courier quote supplies the actual shipping charge.
- A courier serviceability and rate quote remains a hard blocker; `canPlaceOrder` remains false and no order/payment is created.
- The accountant must validate rates, HSN/SAC mappings, place-of-supply treatment, rounding policy and invoice output before production.
