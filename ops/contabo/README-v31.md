# V31–V35 private release plan
The deployment manifest targets the existing Contabo VPS and Neon databases. It must not be run until the provider images pass their container tests and the three separate protected environment files are supplied. The bridge is not an Internet-facing proxy; only local loopback bindings are present. Do not attach the stack to Coolify's public proxy or publish checkout. Keep Railway intact as rollback. The admin's catalog writes remain paused in the candidate.

## Secret configuration (never commit values)
- secrets/admin.env: DATABASE_URL (catalog_app, wearable_catalog, sslmode=verify-full), ADMIN_ACCESS_TOKEN (64 hex characters), MEDUSA_MONITOR_DATABASE_URL (medusa_monitor, wearable_medusa), PAYLOAD_MONITOR_DATABASE_URL (payload_monitor, wearable_payload).
- secrets/medusa.env: DATABASE_URL (medusa_app, wearable_medusa, sslmode=verify-full), JWT_SECRET and COOKIE_SECRET (separate random strong values).
- secrets/payload.env: DATABASE_URL (payload_app, wearable_payload, sslmode=verify-full), PAYLOAD_SECRET (random strong value).
Each file must be root-owned mode 0600 and outside the release source/image. No build-time live credentials. Placeholder build credentials must be overridden; preflight must fail closed when required secrets are missing.

## Verification gates
1. Integrated disposable catalog test passes.
2. Both provider images build from the reviewed lockfiles and pass migration/startup checks on disposable PostgreSQL.
3. Live Neon connections pass TLS and scoped permissions; verify exact 48 SKUs, six drafts and zero published products.
4. Confirm local storefront, authenticated admin, Payload health and anonymous access denial, Medusa health, and dashboard aggregate monitors. CMS administrator creation remains an authorized private setup step.
5. Test encrypted off-server backup and restoration before moving or decommissioning any Railway resources. No live delete or paid upgrade as part of this candidate.
