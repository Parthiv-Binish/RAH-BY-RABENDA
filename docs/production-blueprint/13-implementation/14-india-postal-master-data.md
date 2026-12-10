# India postal master data

## Authoritative source

Use the Department of Posts' **All India Pincode Directory till last month** on the Open Government Data (OGD) Platform India:

- Resource: https://www.data.gov.in/resource/all-india-pincode-directory-till-last-month
- Catalogue: https://www.data.gov.in/catalog/all-india-pincode-directory-through-webservice
- Publisher: Ministry of Communications, Department of Posts
- Refresh cadence stated by the publisher: monthly
- Licence: Government Open Data License - India (GODL); retain attribution and the source/retrieval date with downstream publications.

Do not substitute non-commercial community datasets in this commercial store. The importer below uses the OGD resource API and requires a data.gov.in API key. The resource identifier is configurable because OGD resource identifiers/availability can change.

## Import

Set these environment variables in a trusted operator environment (never commit the key):

- `DATAGOVINDIA_API_KEY`: API key issued by data.gov.in.
- `OGD_PINCODE_RESOURCE_ID`: current resource UUID shown by the official OGD resource page. The importer deliberately requires this value rather than assuming an older cached resource identifier is still active.
- `DATABASE_URL_UNPOOLED`: direct Neon connection string for the intended import branch; alternatively use `DATABASE_URL` if it is a direct connection.
- `DATABASE_SSL=true` when connecting to Neon.

Run against a reviewed Neon branch first:

```sh
pnpm --filter @rah/api db:import-india-postal-master
```

The importer pages through OGD in batches, validates six-digit PINs, matches source states to the existing India state master, and idempotently upserts districts, PIN codes and post offices. It preserves the existing UUID relationships and never deletes records. Unknown state spellings cause a non-zero exit so the data can be reconciled and the idempotent import rerun.

The OGD directory has office, PIN, district and state fields. It does not supply a dependable city/town hierarchy for every office; therefore this importer intentionally leaves `cities` and `post_offices.city_id` empty rather than inventing city assignments. Post-office names are retained as the delivery locality.

## Live validation and refresh

- Use the local Neon master tables for customer PIN search and post-office selection; do not call a remote API on every address form interaction.
- India Post CEPT publishes a PIN validation API in its bulk-customer integration documentation. Access requires the server's public IP to be whitelisted; configure it only after India Post grants access and the API contract/credentials are provisioned.
- Schedule a monthly import only after the OGD API key is installed as a protected secret and a successful staging import has been reviewed. The import is idempotent and can safely be rerun.
- A valid India Post delivery PIN does not prove a private courier's serviceability. Keep shipping eligibility as a separate business/carrier policy.

## Current operational blocker

The application code and Neon schema support the import, but a full directory import has not been run from this environment: no OGD API key or approved India Post CEPT access is available here. The 249 ISO country/territory records are already present in Neon; India remains the address-entry country. The 36 India state/UT records are present. Districts, cities, postal codes and post offices remain unpopulated until the official dataset can be fetched and reconciled.
