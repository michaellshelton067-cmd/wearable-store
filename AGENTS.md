# Engineering agent instructions
## Mission
Deliver a reusable open-source commerce platform and private Oura-branded client concept. No visual homepage builder. Use approved assets; do not claim official affiliation.
## Architecture
Next.js storefront, Medusa commerce, Payload CMS, custom admin, PostgreSQL (Neon), Redis, Coolify/Contabo private staging. Existing Railway staging must remain intact until validated migration.
## Working rules
Work on dev/full-stack-integration or a task branch from it. Inspect existing implementation before adding modules. Prefer integrated working features over placeholders. Never expose secrets, disable authentication, force-push, publish public services, change DNS, enable live payments, or deploy production without explicit approval. Do not modify unrelated services. Use disposable test databases and sandbox credentials only.
## Roadmap in dependency order
V45 register brand settings in Payload, migration, authenticated read and storefront integration.
V46 product management: catalog, variants, media, pricing, revision checks.
V47 inventory: reservations, stock adjustments, reconciliation.
V48 admin: real operational data, permissions, error states, audit trails.
V49 customers: registration, login/logout, rate limiting, owned order access.
V50 orders: checkout, verified sandbox payments, tax, shipping, fulfillment, refunds and webhook idempotency.
V51 editorial and commerce CMS integration; no drag-and-drop page builder.
V52 private infrastructure consolidation, backups, migrations and recovery.
V53 end-to-end, security, accessibility, performance and operational acceptance.
V54 private client demonstration and reproducible handover.
## Acceptance
Inspect latest CI first. Diagnose failures from logs; if logs unavailable, report uncertainty. Run root npm test and storefront tests/build, native provider runtime tests, full-stack integration and dependency security review. Preserve high-severity audit gate. Add regression tests for changes. Verify all four workflows on the same commit before claiming acceptance. Report actual results, commit IDs, outstanding blockers and next task. Do not mark a milestone complete for schema or mock-only work. If blocked on credentials, proceed with independent tasks. Do not invent test results.
## Task execution
Complete as many independent roadmap items as execution limits permit, in small reviewable commits. Keep a durable progress record in docs/agent-progress.md. Stop at production approval boundaries. Open a reviewable pull request rather than merging to main automatically.
