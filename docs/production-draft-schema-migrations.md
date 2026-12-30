# Production draft-schema migrations

Production application startup is read-only with respect to schema management. When `NODE_ENV=production`, `openPostgresDrafts` verifies that the required `wearable_draft` tables exist, that every table has forced row-level security and the service-only policy, and that the runtime database role is neither a superuser nor `BYPASSRLS`. It does not execute schema DDL or seed records.

For a deliberate schema change, use a separately provisioned migration connection:

1. Review the target database and take the normal database backup/snapshot.
2. Pause catalog edits before applying schema or seed changes.
3. Set `MIGRATION_DATABASE_URL` to the intended database using a migration-capable role. Do not reuse the runtime `DATABASE_URL`.
4. Set `DRAFT_SCHEMA_MIGRATION_APPROVED=true` only after verifying the target.
5. Run `npm run migrate:draft-schema`.
6. Restart or health-check the application with the restricted runtime role. Startup must pass its read-only schema/RLS checks.

The migration command requires both the explicit npm script's `--apply` flag and the approval environment variable. It applies the existing base/product/payment schema initialization and then `db/002-security-rls.sql`. It does not run automatically at application startup.

Do not run this command against production as part of this security-branch review. The migration has not been executed against any live database, and the integration tests still require a disposable PostgreSQL instance.
