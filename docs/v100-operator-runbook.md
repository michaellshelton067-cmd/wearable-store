# V100 private release operator runbook

## Scope

V100 is an enterprise private development candidate, not an approved production launch. The six reusable verification suites are orchestrated by .github/workflows/v100-release.yml against the same commit. A green gate establishes isolated CI acceptance only.

## Deployment prerequisites

- Restore authenticated VPS connectivity and verify the pinned host key.
- Configure dedicated TLS database URLs in repository secrets: CATALOG_DATABASE_URL, MEDUSA_DATABASE_URL, PAYLOAD_DATABASE_URL. The scoped provider monitoring URLs are optional for runtime monitoring, but required to verify monitoring features.
- Confirm the existing Coolify and Railway workloads remain untouched.
- Build each application image from the approved commit, retain immutable digests, and verify loopback-only ports before switching.
- Take independently verified backups of the catalog, Medusa and Payload databases. The enterprise CI rehearsal restores a disposable catalog database, not the live provider databases.
- Perform private runtime health and browser checks. Keep checkout and publishing disabled until actual commercial prerequisites are verified.

## New enterprise feature flags

ENTERPRISE_ENABLED enables additive enterprise tables. ENTERPRISE_WORKER_ENABLED processes internal tasks only when maintenance writes are not paused. AI_ASSISTANT_ENABLED enables an explicit owner-requested AI review using four aggregate catalog counts, with OPENAI_API_KEY and AI_CONTENT_MODEL required. SUPPLIER_FEED_ENABLED requires an operator-configured HTTPS feed URL, allowed domain, supplier reference and token. All these flags default to disabled. Never provide a request-controlled provider URL or log tokens.

Settlement and profit reports consume manual review inputs and do not post ledger entries. Support cases do not send email or issue refunds. Private experiments do not route production traffic or declare winners. Procurement plans do not submit orders. The supplier adapter implements a normalized JSON feed contract; no real supplier has been verified. AI responses require human review and may incur API charges.

## Production release decision

Require the same-commit release gate, resolved dependency findings, backup and recovery evidence, validated deployment credentials, live health checks and an explicit operator release decision. Commercial launch additionally requires verified seller and supplier rights, truthful catalog claims, stock, pricing, shipping, returns, privacy and payment-provider verification. The guarded release-switch script supports immutable image switching and health-gated rollback; it does not reverse database migrations.

No live financial posting, production schema migration, customer messaging, supplier order, AI request or public launch was performed during this development phase.
