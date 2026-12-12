# Setter Program

This is an additive, reversible implementation behind a feature flag. The ticket service repository was audited but intentionally not changed.

## Audit before implementation

The portal's active backend store is Neon/Postgres through `@neondatabase/serverless`, using `DATABASE_URL` (or the legacy-compatible `NEON_DATABASE_URL`). The checked-in `server/data/*.json` files are legacy artifacts and are not used by the current `server/store.js`. The Render deployment must keep using a persistent Neon database; do not point the setter program at local JSON or an ephemeral Render filesystem.

Login uses existing email/password verification plus Google and GitHub Passport OAuth. Sessions are bearer tokens persisted in the `sessions` table and held by the frontend in local storage. Passport's Express session is only used for short-lived OAuth flow state and currently uses in-memory `memorystore`. Existing admin screens use the shared `ADMIN_PASSWORD` header. Before this change there was no persisted role system; the additive migration gives every account the `client` default role while `x-admin-key` continues to represent the existing admin.

The ticket service (`tr-ticket-service`, the repository matching the requested Discord ticket system) is a stateless Vercel/Discord REST service with no database. It was not modified.

## Enable/disable

The program is enabled by default. The frontend reads its availability from `GET /api/setters/config`; it does not require a build-time Vite flag. To disable it, set the backend value to `false`:

```text
SETTER_PROGRAM_ENABLED=false         # Render/backend opt-out
```

With the backend flag off, `/api/setters/*` returns 404 and the frontend removes Setter navigation and redirects Setter routes away after reading the config endpoint. Re-enable or disable without rebuilding the frontend; the backend configuration change takes effect on its next process restart. Existing data is not deleted.

## Routes

- `GET /setters` — public indexable program page; authenticated visitors see their own application/status or the application form.
- `GET /api/setters/config` — public pay/cap configuration.
- `GET /api/setters/me` — authenticated applicant's own status only.
- `POST /api/setters/applications` — one application per account/Discord username.
- The existing `/admin` OPS console includes a Setters tab using the same `tr_admin_session` / `x-admin-key` login; `/admin/setters` remains a direct route to the same Setter admin shell.
- `GET/PUT /api/setters/admin/settings` — admin-only settings.
- `POST /api/setters/admin/applications/:id/approve|decline|question` — review actions with audit entries.
- `POST/DELETE /api/setters/admin/test-data` — admin-only test fixtures and deletion.

Staff can review applications and active setters, but cannot approve, change settings, or see unmasked wallets. Only admin can approve, edit settings, access payouts, and see wallet addresses. Applicants can only read their own status.

## Database and migration

The migration is at `server/migrations/001_setter_program.sql`. The API also creates the same additive schema lazily on first enabled request, matching the portal's existing schema convention. It creates settings, audit log, applications, setters, leads, check-ins, earnings ledger, payouts, and training lesson tables, plus the `accounts.role` column. No existing rows are deleted or rewritten.

## Test mode

Use the **test data seed** endpoint from an authenticated admin integration or the admin shell's test-data controls when exposed. Test rows are marked `is_test` and excluded from real lists/totals. `DELETE /api/setters/admin/test-data` removes only rows marked `is_test` from setter tables.

## Verification

From the portal repository:

```bash
npm install
npm run build
npm test
```

The unit tests cover setter-code format, duplicate detection, settings defaults, wallet masking, the enabled-by-default behavior and explicit backend opt-out, shared OPS authorization for each Setter admin endpoint, staff restrictions, approval/audit side effects, and applicant data isolation. Existing checkout/Whop, ticket/Discord, streak, promo, referral, messaging, and project initialization code paths were left unchanged.
