# Product media upload and delivery

## Admin API
- `GET /api/v1/admin/catalogue/products/:productId/media` — list media metadata.
- `POST /api/v1/admin/catalogue/products/:productId/media/upload-intents` — create a short-lived signed image PUT URL.
- `POST /api/v1/admin/catalogue/media/:mediaId/complete` — verify the stored object and publish it to the catalogue.
- `DELETE /api/v1/admin/catalogue/media/:mediaId` — soft-delete the media record and attempt object cleanup.

Requires staff MFA and `catalogue.media.write` for upload, completion and deletion. Product Manager and platform administrator roles receive this permission.

## Storage configuration
The API uses an S3-compatible object store. Set the following only after creating a private bucket and credentials:
- `MEDIA_S3_ENDPOINT` — optional custom S3 endpoint (for R2/other S3-compatible providers).
- `MEDIA_S3_REGION` — defaults to `ap-south-1`; use the provider's required region.
- `MEDIA_S3_BUCKET`, `MEDIA_S3_ACCESS_KEY_ID`, `MEDIA_S3_SECRET_ACCESS_KEY` — required together.
- `MEDIA_PUBLIC_BASE_URL` — optional HTTPS CDN/public bucket base URL. Without it, the API returns short-lived signed GET URLs.
- `MEDIA_UPLOAD_URL_TTL_SECONDS` and `MEDIA_SIGNED_GET_URL_TTL_SECONDS` — signed URL lifetimes.

The upload API stays disabled unless bucket and credentials are all configured. No storage bucket, CDN, provider account or credentials have been provisioned by this implementation.

## Upload flow and controls
1. Staff requests an upload intent with variant association, image MIME type, expected byte size, alt text and optional focal point.
2. API creates a random storage key under the product prefix and a short-lived signed PUT URL. The original filename is never used as a storage path.
3. Browser uploads directly to object storage with the exact signed `Content-Type` header.
4. Staff confirms the upload. API checks object size and declared MIME type, downloads at most 10 MB for magic-byte detection, and rejects a mismatch.
5. Only verified objects become `UPLOADED` and `PUBLIC`; public product detail returns their CDN URL or a short-lived signed GET URL.

Supported image types: JPEG, PNG, WebP and AVIF. Maximum size: 10 MiB. SVG, HTML and arbitrary file types are rejected. Alt text is required. Upload, confirmation and deletion are audited. Media changes return an active product to IN_REVIEW and require a different staff member to republish it.

## Provider setup requirements
Configure bucket CORS to allow the exact `WEB_BASE_URL` origin, `PUT` method and `Content-Type` request header. Keep the bucket private; the API/CDN public base URL should expose only verified product media. Restrict API credentials to the dedicated bucket and required object actions. Use TLS for endpoint and CDN.

## Limitations / launch gates
- No image resizing, responsive derivatives, EXIF stripping, malware scanning or human moderation pipeline is included.
- CDN cache invalidation and image transformation policies are provider-side.
- Failed uploads are marked and hidden; the hourly cleanup worker removes pending/failed objects older than 24 hours and retries soft-deleted object cleanup after one hour.
- The public storefront image component and final image dimensions still need UAT.
- Do not configure public bucket access or production credentials until storage policy, retention, CORS and domain are approved.

## Cleanup worker
The staging Blueprint includes `rah-product-media-cleanup-staging`, scheduled hourly at minute 15. It processes up to 100 records per run using `FOR UPDATE SKIP LOCKED`, deletes expired or already-deleted objects, records cleanup completion and appends an audit event. The cron service must receive the same S3 endpoint, region, bucket and least-privilege credentials as the API. If storage is not configured, the worker safely skips without changing records.
