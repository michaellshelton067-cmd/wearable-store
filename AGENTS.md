# Engineering agent instructions
## Mission
Deliver a reusable open-source commerce platform and private Oura-branded client concept. No visual homepage builder. Use approved assets; do not claim official affiliation.
## Architecture
Next.js storefront, Medusa commerce, Payload CMS, custom admin, PostgreSQL (Neon), Redis, Coolify/Contabo private staging. Existing Railway staging must remain intact until validated migration.
## Working rules
Work on dev/full-stack-integration or a task branch from it. Inspect existing implementation before adding modules. Prefer integrated working features over placeholders. Never expose secrets, disable authentication, force-push, publish public services, change DNS, enable live payments, or deploy production without explicit approval. Do not modify unrelated services. Use disposable test databases and sandbox credentials only.
## Active priority
Pause general V71-V100 work. Active priority: implement docs/PRODUCT_MODULE_SPEC.md and docs/SEO_NATIVE_SPEC.md in docs/product-roadmap.md PROD-01 through PROD-26 order. Maintain docs/agent-progress.md. Preserve PAY-01–15 and run payment regression; external payment acceptance remains open. No automatic payment routing, rule builder, arbitrary plugins or live activation. Fees stay off. SEO is native from initial product creation; shared validation across all write paths. Keep private authentication and noindex.
Use cost-free local acceptance before commits. Keep PR 32 open. Use [skip ci] on pushes. Hosted CI stays off until secrets, workflow permissions and client assets clear public repository review. Only free standard runners may be used after clearance. Distinguish local results from external sandbox and hosted acceptance.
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
Include connected-stack acceptance and recovery evidence in V54.
## Sandbox payment integration
V55 integrate payment management and official dashboard links into the existing admin.
V56 encrypt credentials with a separately managed key, mask identifiers, restrict access and audit rotation.
V57 verify Stripe sandbox account identity and capability state.
V58 integrate Stripe Payment Element with server-priced orders.
V59 integrate Express Checkout with eligible dynamic wallets.
V60 verify eligible installment methods, redirects and declined payments.
V61 integrate PayPal sandbox checkout with server-side order verification.
V62 connect PayPal sandbox accounts and verify merchant identity.
V63 persist provider transaction IDs, currencies and immutable ledger entries.
V64 authorize and capture with idempotent retries.
V65 enforce refund limits under concurrent full and partial refunds.
V66 verify webhook signatures on raw requests before processing.
V67 deduplicate deliveries and recover from delayed or out-of-order events.
V68 reconcile provider balances and orders, surfacing discrepancies.
V69 rehearse outage recovery, credential rotation and audited operator workflows.
V70 demonstrate connected sandbox acceptance for both providers with redacted evidence.
Keep live payments disabled. Never expose secrets in logs, browser responses or fixtures. Require verified provider outcomes before fulfillment.
## Acceptance
Inspect latest CI first. Diagnose failures from logs; if logs unavailable, report uncertainty. Run root npm test and storefront tests/build, native provider runtime tests, full-stack integration and dependency security review. Preserve high-severity audit gate. Add regression tests for changes. Verify all four workflows on the same commit before claiming acceptance. Report actual results, commit IDs, outstanding blockers and next task. Do not mark a milestone complete for schema or mock-only work. If blocked on credentials, proceed with independent tasks. Do not invent test results.
## Task execution
Complete as many independent roadmap items as execution limits permit, in small reviewable commits. Keep a durable progress record in docs/agent-progress.md. Stop at production approval boundaries. Open a reviewable pull request rather than merging to main automatically.
