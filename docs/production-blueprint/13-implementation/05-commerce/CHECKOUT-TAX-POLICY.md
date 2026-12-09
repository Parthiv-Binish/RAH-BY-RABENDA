# Checkout tax policy administration

## API
- `GET /api/v1/admin/checkout-pricing/policies`
- `POST /api/v1/admin/checkout-pricing/policies`
- `POST /api/v1/admin/checkout-pricing/policies/:policyId/activate`

All routes require staff MFA and the finance checkout-policy permission. Finance and platform-admin roles receive the permission through the reference seed.

## Policy contents
- Seller GSTIN and Indian seller registration state.
- Whether catalogue prices are tax-inclusive or tax-exclusive.
- Shipping GST tax category.
- Effective-from and effective-to dates.
- Draft/active/retired lifecycle.

## Activation controls
- No policy is seeded or activated by default.
- A policy can only be activated while its effective date range includes today.
- Seller state and shipping tax category are revalidated at activation.
- Only one policy may be active at a time; activation retires the previous active policy under an advisory lock.
- Activation is audited.

## Finance owner tasks before checkout pricing can be enabled
- Confirm the correct legal GST registration/GSTIN and registration state.
- Confirm the catalogue price tax-inclusion policy with the accountant.
- Configure tax categories and effective GST rates, HSN/SAC and product mappings.
- Confirm shipping tax treatment/category.
- Obtain accountant/legal sign-off on place-of-supply and invoice requirements.

This policy schema is a controlled configuration mechanism, not a declaration that tax compliance has been established. Checkout must remain blocked until Finance activates an approved policy and the tax calculation logic is tested against approved examples.
