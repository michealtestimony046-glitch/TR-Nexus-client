# Project onboarding backend

The additive router is mounted at `/api/project-onboarding`. It preserves `/api/project-testing` and adds no frontend behavior.

## Client API

All routes require `Authorization: Bearer <existing session token>`. Every project read/write checks that the authenticated account email owns the project; a non-owner receives the same 404 as an unknown project.

- `GET /:id` returns a safe project summary, checklist, client-visible links/files, and visible project-testing updates. It does not return tester records, internal events, or storage keys.
- `PATCH /:id/checklist/:key` accepts `status: "pending" | "done"` and/or `value` (up to 2,000 characters).
- `POST /:id/links` accepts `{label,url,kind}`; URLs must be HTTPS. Client-created links are visible by default.
- `POST /:id/files/prepare` accepts `{filename,mime,size}` and returns `{uploadUrl,storageKey,expiresIn}`. Upload bytes directly to that presigned PUT URL, supplying the declared content type. URL expires after five minutes.
- `POST /:id/files/complete` accepts `{storageKey,filename,mime,size,kind}` after PUT succeeds. The backend checks project-key prefix and HEAD metadata before recording the metadata.
- `GET /:id/files/:fileId/download` returns a five-minute signed GET URL only for an owned, visible file.

## Admin API

Use the existing `x-admin-key: <ADMIN_PASSWORD>` header. The same project paths accept admin authorization; admin reads include internal checklist/link/file metadata, and admin file uploads can set `visible_to_client:false`. Admin-only settings are `GET /admin/settings` and `PUT /admin/settings`. Editable settings include platform checklist templates, allowed extension/MIME map, max upload size (1 byte–10 MiB), test length, and update message templates. Admin can mark checklist items done with `PATCH /:id/checklist/:key`. File visibility can be changed with `PATCH /:id/files/:fileId` and `{visible_to_client:boolean}`.

## Render environment variables and Cloudflare R2

Set these backend-only variables in Render (never in Vite/client environment):

- `R2_ACCOUNT_ID` — Cloudflare account ID.
- `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` — R2 S3 API credentials.
- `R2_BUCKET` — exact private bucket name.
- Existing `ADMIN_PASSWORD` and `DATABASE_URL` remain required for their existing purposes.

Create/configure the bucket: (1) sign in to Cloudflare and select the account; (2) open **R2 Object Storage** and create a bucket (choose a unique name; do not enable public access/custom domain); (3) open **Manage R2 API Tokens**, create a token scoped to this bucket with Object Read & Write permissions, and copy its access-key ID and secret once; (4) copy the account ID; (5) add the four values above to the Render service's Environment settings and redeploy; (6) confirm the bucket remains private and test signed upload/download only through the API. The backend uses the account's standard `https://<account-id>.r2.cloudflarestorage.com` S3 endpoint and 300-second presigned URLs.

## Validation and limitations

Allowed defaults: PNG, JPEG (`jpg` and `jpeg`), WebP, PDF, CSV, DOCX, and TXT; maximum 10 MiB. Extension and declared MIME are checked before signing and object size/content-type metadata are checked on completion. Filenames are normalized and sanitized. A presigned browser-to-R2 upload cannot establish the actual byte-level file signature; metadata verification is not malware or content scanning. **Malware scanning is not included.** Follow up with a quarantine/scanning pipeline (for example, private quarantine prefix plus antivirus/content inspection before making metadata visible), and consider server-side signature sniffing. Do not log signed URLs, credentials, or object key contents.

The migration is `server/migrations/003_project_onboarding.sql` and is additive/rerunnable. The router lazily creates required tables on first call to match existing portal schema behavior. For deployed production, apply the migration to Neon before enabling client use.

## Official reference

- Cloudflare R2 presigned URLs: <https://developers.cloudflare.com/r2/api/s3/presigned-urls/> — includes S3-compatible presigning and browser CORS considerations.
