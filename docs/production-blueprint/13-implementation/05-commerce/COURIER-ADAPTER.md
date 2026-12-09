# Courier adapter contract

The shipping integration is provider-neutral until the business selects and provisions a courier account.

## Contract
- Provider input: pickup and delivery Indian PIN codes, package weight in grams, declared value in paise, and prepaid/COD mode.
- Provider output: serviceability, provider/service identifiers, INR charge in paise, estimated delivery days, quote reference and expiry.
- The adapter rejects malformed, mismatched, negative, or expired quotes.
- No provider configured means `PROVIDER_NOT_CONFIGURED`; an unserviceable PIN pair means `NOT_SERVICEABLE`.
- A failed/invalid provider response never becomes zero-cost shipping.

## Current status
- Provider interface and fail-closed quote validator implemented with unit tests.
- Checkout preflight calculates total package weight from variant weights and blocks missing weights.
- No carrier API credentials or provider-specific adapter are configured.
- Checkout remains blocked until a courier is selected, credentials are configured, pickup warehouse is allocated and a live quote is returned.

## Provider adapter acceptance
A concrete adapter must validate authentication, pickup and destination PIN codes, package dimensions/weight, declared value, COD availability/fees, insurance, serviceability, rate, ETA and quote expiry. The final quote must be revalidated at order placement.
