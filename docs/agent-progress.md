# Agent progress
## Baseline
Last confirmed green full-stack baseline: 39a9620ef1080d8355b71009a229752fb05dc89b (all four workflows passed). Later branding commits exist but CI failures were reported without available logs. Failed jobs were requested to rerun; verify current results before claiming success.
## 2026-12-15 - 49bb124
Registered the fixed Payload global, migrated disposable PostgreSQL and verified an editor update, denied anonymous GET and reader POST, authenticated storefront rendering and reader key exclusion from homepage HTML. Configure server-side PAYLOAD_INTERNAL_URL (http://payload.railway.internal:3001 or http://127.0.0.1:3001) and PAYLOAD_READER_KEY. Missing or invalid settings retain the selected profile.

Local Node 26.7.0 differs from CI Node 22.23.5. Root tests passed 84/84, storefront 20/20, both Next builds passed and test:postgres passed on a separate wearable_ci database. Runtime audits at high passed for root and storefront (zero findings), Payload (5 moderate) and Medusa (61 moderate). No gate changes.

All four push runs failed at 77dd04d. Sampled job logs returned BlobNotFound, so cause remains unconfirmed. Local checks reproduced and fixed implicit-any validators. Native Medusa, complete connected stack, remediation candidates and four green workflows at one revision remain outstanding.

## 2026-12-15 - e1987b6
V46 pricing now reads the validated private variant projection on product pages. Storefront tests passed 21/21 and production build passed. A loopback fixture serving disposable PostgreSQL rows verified rendered size 6 draft pricing and size 7 reference fallback on the gold product. This isolated check did not exercise Medusa.

[Draft PR 32](https://github.com/michaellshelton067-cmd/wearable-store/pull/32) remains unmerged. All four workflows failed on be1ed47. GitHub check annotation 152460887431 explicitly reports that the core job could not start due to account payments or spending limit. Account owner action is needed for hosted CI. Recheck all four on the same revision once available.

## 2026-12-15 - 253c181
V46 added per-finish views of the existing schematic, accessible descriptions and optional captions. No approved photos were present. The authenticated editor restores a selected version by appending a new revision. PostgreSQL and SQLite reject stale revisions. Catalog copy preserves the history.

Root 84/84, storefront 22/22, storefront build, PostgreSQL integration and disposable copy passed. Headless Edge verified an authenticated edit against local PostgreSQL, the built 375px storefront image label and caption via a loopback proxy, and restoration as a new revision. Hosted runs on c034dc3 all failed.

## 2026-12-15 - 6ef944f, 16a571a and dc05f3e
Private admin can compare 48 draft stock counts to authenticated Medusa levels, including reservations and availability. The comparison is read-only. The native cart test now always restores its disposable published fixture. ADMIN_READER_TOKEN is optional and grants operational visibility without editing rights.

Local checks used Node 22.23.5, disposable PostgreSQL 19.0, Redis 8.2.10 and process-local aliases for private hostnames. All three application builds, both provider migrations, repeated Medusa seed and inventory adjustment/reset passed. The connected runner passed with the reconciliation changes before the admin role change. This included admin edits, rendered content, a 120-request quote run at concurrency 12 (p95 91 ms), outage recovery, sandbox ledger and webhook checks, and catalog backup/restore. Native pricing/cart, reservation/cancellation, split fulfillment, tracking and delivery tests passed. After the role change, root passed 87/87. Storefront passed 22/22. Edge verified disabled reader controls, unavailable inventory messaging, editor writes, mobile rendering and media restoration.

GitHub Actions billing remains an external acceptance dependency. The local PostgreSQL version differs from CI 18. Medusa reported a local event bus and in-memory locking during disposable checks. No production readiness is implied.

## Next task
Continue V48 audit coverage and V49 customer registration, authenticated login/logout and owned order access. Re-run the full suite on a clean disposable stack before acceptance. Keep PR 32 unmerged.
## Remaining
V46–V54 as specified in AGENTS.md. Real external sandbox credentials and production approval remain separate gates.
## Handoff
Update this file with verified commit IDs, tests, blockers and next actionable task after each development batch.

## 2026-12-15 | V52 and payment roadmap
Base 2032f74 synchronized. All four push checks failed, connected log returned 404, cause unconfirmed. Scoped provider build defaults to the build command and adopted Next's generated Payload TypeScript settings. Node 22.23.5 root 98/98, storefront 25/25, storefront and Payload builds passed. Docker absent, image execution pending. Production audits reported zero high/critical, Medusa 61 moderate and Payload 5 moderate. Next verify connected migrations, recovery and admin payments.

## 2026-12-15 | V54 through V57 and PayPal sandbox access
After 26d0897, added the admin connections panel, verified-before-save provider requests, encrypted PostgreSQL credentials, revision locking and role history. Node 22.23.5 root 100/100, PostgreSQL 2/2, storefront accessibility at both widths and Edge editor/reader checks passed. Provider verification used simulated responses. No external credentials used. PayPal verifies app access only.

Local PostgreSQL 19 and Redis 8.2.10 with process-local aliases passed provider builds, migrations, seeding, inventory reset and connected-stack checks including owned orders, outage recovery, ledger/webhook replay and catalog restore. Quote p95 72 ms for 120 requests at concurrency 12. First run lacked the inventory fixture. Retry exposed a reused limiter identity, now randomized per run. CI uses PostgreSQL 18. Docker and hosted acceptance remain outstanding. Next verify native order workflows, reconciliation and real sandbox accounts.

## 2026-12-15 | V63 and V68 local ledger
Payment connections pushed in 3d96c93. Native Medusa pricing, persisted cart, reservation and cancellation, split fulfillment, tracking and delivery passed. Added authenticated USD sandbox transaction history and reconciliation against stored balances. Root 100/100, PostgreSQL 3/3 on a new database, and Edge editor/reader checks passed including exact large amounts. The connected run preceded this report addition. External provider reconciliation, payment UI and merchant verification remain open. Next rehearse clean Docker recovery and verify sandbox account connections before provider checkout acceptance. Keep PR 32 open.

## 2026-12-15 | V58 through V70 private payment batch
Base 58f7b13 on PR 32. Added opted-in Stripe Payment Element, Express Checkout, automatic methods, PayPal sandbox approval and capture, durable provider selection, signed event processing, operator reconciliation and idempotent full refunds. See docs/local-payment-acceptance.md and docs/runner-isolation.md. Checkout reads its own server settings. No vault key shared with storefront.

Local Node 22.23.5 passed root 103/103, storefront 25/25, build, two-width accessibility, PostgreSQL 3/3 and the additional payment integration suite. Edge ran simulated form, wallet and PayPal return paths. PostgreSQL 19 and Redis 8.2.10 supported the connected suite with a fresh Medusa database, native inventory reset, owned orders, restarts and catalog restore. Reused local provider builds and seeded Payload. Quote p95 86 ms at concurrency 12 over 120 requests. Runtime audits passed the high gate with 61 moderate Medusa and 5 moderate Payload findings.

No real provider calls, live payments, infrastructure provisioning or workflow changes. The base had four failed workflows with missing logs. Push uses the skip directive to avoid Actions costs. Hosted acceptance is outstanding. Next verify external sandbox eligibility, declines and signed callback delivery, and connect provider history to admin. The shared Windows host lacks a verified runner isolation boundary.

## 2026-12-15 | Provider transaction management
Checkout batch 2de2464 pushed to open PR 32. No push workflow runs returned. Added an authenticated, read-only transaction projection for shared disposable PostgreSQL storage, recent event details and indexes. Internal payment IDs support operator reconciliation. Sensitive gateway identifiers and customer IDs are excluded.

Before push, root 103/103, storefront 25/25, gateway and payment integration 4/4, local database copy 1/1, editor and reader Edge checks, and simulated checkout browser checks passed. Operator list returned both refunded test records. Connected acceptance passed again on a fresh catalog with backup and restore, p95 123 ms at 120 requests and concurrency 12. Native Medusa pricing, cart, order reservation, cancellation, split fulfillment and delivery passed. No provider account acceptance claimed. Next verify sandbox identities, wallet availability, redirects, webhook delivery and refund settlement with authorized test credentials. Keep hosted runs off and PR 32 open.

## 2026-12-15 | V71 through V75 admin foundation
Started at synchronized 6a86d70 with only the untracked admin specification. Both push and PR runs were absent under cost controls. Preserved the specification and added the 101-route matrix with proposed numbering in 75a1775. Added section and SKU search, browser disconnect, opt-in manual profiles, editor role enforcement, normalized duplicate checks, server search, sorting, pagination, private notes, tags and revision history. See docs/admin-roadmap.md for setup and open gaps.

Node 22.23.5 passed root 105/105, storefront 25/25, build, two-width accessibility and PostgreSQL 3/3. Mobile Edge verified same-name creation, duplicate rejection, concurrent edit conflict, note persistence, search, role isolation and SKU navigation. The browser script also checked 21 tied names over two pages via HTTP. PostgreSQL 19 and Redis supported the connected suite with fresh catalog and Medusa databases, existing provider builds and seeded Payload. Quote p95 190 ms at concurrency 12 over 120 requests. Restarts, customer isolation and catalog recovery passed. Native Medusa inventory, cart, reservation, cancellation, split fulfillment and delivery passed. Production dependency audits passed the high gate with 61 moderate Medusa and 5 moderate Payload findings.

Hosted acceptance remains unverified. No automatic identity linking, customer exports, marketing consent or staff-specific audit identities. Next extend scoped selection and validated CSV workflows under V76, then verify identity linking separately. Keep PR 32 open and skip hosted CI.

## 2026-12-15 | Payment priority and PAY-01
Paused general admin development at 891f098. Specification, gap matrix, CI review and instructions in 498428e. Added explicit admin-managed sandbox credentials with separate runtime encryption, guarded gateway setup pages, checkout availability, priority, presentation and revision-safe rollback. Admin and checkout must share a private database and opt into managed mode. No live storage or activation.

Node 22.23.5 root 105/105, storefront 25/25, production build, two-width accessibility, PostgreSQL 3/3, payment integration 2/2 and Edge gateway and checkout tests passed. Provider APIs were simulated. Local PostgreSQL 19 and Redis supported the connected stack with existing provider builds, fresh catalog and Medusa databases, customer isolation, restarts, backup and restore. Quote p95 137 ms for 120 requests at concurrency 12. Native inventory, pricing, cart, reservations, cancellation, split fulfillment and delivery passed. Production audits had 61 moderate Medusa and 5 moderate Payload issues, none high or critical. Connected acceptance ran before final rotation and disconnect safeguards. Targeted payment and browser tests reran after them.

External sandbox acceptance, hosted clearance and native payment-to-order binding remain open. Proceed with PAY-02 method controls while preserving native eligibility and explicit customer choice. See docs/payment-roadmap.md.

## 2026-12-15 | PAY-02 existing-order manual choices
PAY-01 pushed as 27d3b25 after local acceptance. Added versioned manual payment settings, bank transfer, cash on delivery and checks on authenticated Medusa order history. Only unpaid, pending, unfulfilled orders qualify. No automatic payment, stock or fulfillment effects.

Node 22 root 107/107, storefront 25/25, build, accessibility, gateway admin browser and manual PostgreSQL concurrency tests passed. Connected Medusa, PostgreSQL, Redis and Next.js verified owner selection, disabled method rejection, cross-account and origin denial, idempotent retries, conflict rejection and continued unpaid status. Settings restored after testing. Remaining PAY-02 provider eligibility is blocked on real sandbox access. Native payment settlement is separate. Next extend PAY-03 transaction search and details without exposing private references to readers.

## 2026-12-15 | PAY-03 transaction review
Manual preferences pushed in cc4effb. Added server search and pagination, filterable transaction details, full event history, editor-only reference lookup, provider status recheck, sanitized operation outcomes and optional page export with snapshot verification. Local Node 22 tests passed 109/109 root, 25/25 storefront and 4/4 payment integration. Edge verified payment search, detail navigation, gated CSV download and manual configuration. Simulated checks covered successful lookup and failure retention. Native order linking, capture and void remain gaps. Next guard provider partial refunds and verify recovery from indeterminate responses.

## 2026-12-15 | PAY-04 original-method refunds
PAY-03 pushed as 7b70785. Added database refund holds, request and review credentials, independent per-operation limits, controlled reason codes, immutable request identity, timeout reservation and partial-to-full balance handling. Browser verified a partial request, reviewer rejection and release. Node 22 passed 109 root, 25 storefront and five payment integrations after fixing a fixture that reused another runtime encryption key. Both staff limits tested. No real provider refund submitted. Line-item, credit note, store credit and restocking work remains. Next bind managed online choices to owned Medusa orders and verify captured amounts before native synchronization.

## 2026-12-15 | PAY-05 owned orders and capture recovery

Resumed from 5dba355 with no push or PR workflow runs on that SHA. Bound managed checkout to owned Medusa orders. Added PostgreSQL coverage for mismatched capture IDs and concurrent replay. Node 22 passed 111 root tests, 25 storefront tests and the order payment integration. Earlier local logs show storefront build, accessibility, connected customer ownership checks and native Medusa recovery after lost acknowledgement with synthetic evidence. Production dependency audits passed the high threshold with 61 moderate findings in Medusa and five in Payload. No external payment, hosted acceptance or fresh full-stack run. Next verify external sandbox captures and add asynchronous rechecks for unsynchronized payments.

## 2026-12-15 | PAY-05 manual asynchronous rechecks

Started clean at 1410b23. GitHub returned zero push and PR runs for that SHA. Extended the guarded Medusa sync command with a ten-row batch and five-minute cooldown. Existing reconciliation checks pending outcomes without requesting capture. Failed checks record a sanitized event and allow the batch to continue. No automatic schedule, live credentials, fulfillment or fees.

Node 22 local results before commit were 111 root, 25 storefront, storefront build and seven payment database integrations passing. Two workers, delayed success, cooldown and provider failure used synthetic evidence. Native Medusa recovery separately verified one capture and no fulfillment after lost acknowledgement. Full stack passed with checkout disabled, including Payload, customer isolation and backup restore, after resetting one unreserved OR5-GOLD-6 unit left by the disposable fulfillment fixture. Four production audits passed at high with 61 moderate Medusa and five moderate Payload findings. No external sandbox or hosted acceptance. Next verify real sandbox outcomes when accounts are available and address native authorization, cancellation and refund coordination.

## 2026-12-15 | PAY-05 dependency review

Started clean at 3ced7c9. GitHub reported zero push or pull-request workflow runs for that commit. The four runtime audits initially reported 66 moderate findings. Medusa 2.23.1 pinned glob 14.0.2. Overriding that exact version to 14.0.6 fixed the ignore pattern brace expansion and path handling advisories and all 61 dependent findings. Kept unrelated optional lock entries. Medusa build, migrations, seed, native inventory, pricing, cart, order, cancellation, reservation, fulfillment, payment and connected stack checks passed locally. Root, storefront and Medusa now report zero runtime findings.

Payload has five related moderate findings. The Drizzle toolchain under @payloadcms/db-postgres uses @esbuild-kit/core-utils which still requires esbuild ~0.18.20 even at its latest release. The advisory concerns cross-origin access to the esbuild development server. No compatible patch was offered. Do not expose that development server. Recheck the upstream toolchain before upgrading. An override across incompatible pre-1.0 minor versions was deferred. All four high-severity gates passed without changing thresholds.

## 2026-12-15 | PAY-05 native lifecycle

Dependency review pushed in a7990eb. Implemented opt-in linked Stripe card authorization and explicit delayed capture or void. Preserved immediate capture and PayPal checkout. Reused Medusa system payment sessions, authorization, capture workflow, cancellation and payment collection APIs, refund workflow and order credits. Added cumulative refund reconciliation, linked staff holds, provider rechecks, guarded replay and sanitized diagnostics. No order creation, reservation adjustment or shipment in the synchronizer.

Local Node 22 results across this batch were 113 root tests, 25 storefront tests, nine payment integrations, three PostgreSQL tests and one local database copy. Storefront build and two-width accessibility, simulated checkout and gateway admin browsers, customer admin browser and connected owned order checks passed. Medusa and Payload builds and type checks passed. The full stack passed with checkout disabled, including outage recovery and catalog backup restore. Native inventory, cart, cancellation, split fulfillment and delivery tests passed on fresh local fixtures. Existing disposable databases were preserved with a _prelife suffix.

The initial native refund replay exposed a changed net order total. Verification now includes recorded credits. The final native run verified authorization, capture, lost acknowledgements, partial then full refunds, void, duplicate replay and refund before capture notification. A worker exit test used a second committed receipt table and a new process after the catalog disconnect. Provider responses were synthetic throughout. Hosted workflows remain disabled. External provider settlement and private callback acceptance require authorized sandbox accounts. Do not infer PayPal authorization-only support or a verified refund amount from a status alone.

## 2026-12-15 | PAY-06 delivery management

Local PAY-05 batch pushed in 3d43357. Reused private gateway setup, signature checks, transaction permissions and provider reconciliation. Added verified delivery persistence, digest conflict handling, PayPal freshness, bounded retry, dead letters and audited editor replay. Node 22 passed 113 root, 25 storefront and ten payment integrations including synthetic outage and recovery. Gateway tests passed after adding stale PayPal coverage. Build, two-width accessibility and checkout, gateway and CRM browsers passed with reader replay denied. Real sandbox destination registration and delivery remain unverified. Next implement scoped recovery for owned unpaid attempts.

## 2026-12-15 | PAY-07 scoped recovery and PAY-06 migration correction

PAY-06 pushed in b794e82. The connected catalog exposed an inbox name collision with the separate simulator. Added a compatibility migration to sandbox_provider_deliveries and exercised both schemas. Moved retry eligibility to the database clock after a timing-sensitive repeat failed. Recovery now records normalized provider failure states and available card deadlines. Authenticated customers see unpaid reminders and can issue, rotate, redeem or revoke scoped links. Provider retry checks refuse ambiguous outcomes. No automatic reminders or provider changes.

Local Node 22 passed 114 root tests, 25 storefront tests and eleven payment integrations. Production storefront build, accessibility, local HTTP smoke, migration on the existing catalog and connected Medusa owner, foreign account, single redemption and manual selection checks passed. Simulated provider evidence only. Next reuse the same mechanism to issue and monitor links before selecting a gateway.

## 2026-12-15 | PAY-08 owned order links

PAY-07 pushed in 12cacba. Added pre-gateway issuance to the existing owned Medusa order path. Quoted links appear in transaction search. Timeline events cover issue, rejected token, redemption, supersession and revocation. Manual selection revokes the competing link. A retry retains its existing provider. There is no separate draft checkout, guest payment, external message or automatic routing.

Final local results for this batch were 114 root, 25 storefront and twelve payment integration tests. Storefront production build, accessibility, gateway admin browser and connected HTTP stack passed. Preserved the previous disposable catalog as wearable_catalog_life and reset the unreserved fulfillment fixture unit before the connected rehearsal. Real local Medusa and Payload, admin restart recovery, backup restore, webhook deduplication and customer isolation passed. The separate managed order run with VERIFY_LINK_BROWSER=true verified Edge redemption, fragment removal, the same payment ID, rotated link rejection, foreign denial, single use and manual fallback. The database test verified concurrent settlement produced one synthetic application. Runtime audit results remained zero for root, storefront and Medusa, five moderate Payload findings and no high or critical findings.

Outstanding external work requires authorized Stripe and PayPal sandbox accounts and approved private callback delivery. No external settlement or hosted acceptance claimed. No public exposure, DNS update, paid infrastructure or live payment change. Next obtain redacted provider lifecycle evidence before wider acceptance.

## 2026-12-15 | PAY-09 payment disputes

Started clean at f355ee0. GitHub returned zero push and PR runs. Revised PAY-11, PAY-12 and PAY-14 scope. Added authenticated dispute management, deadline alerts, provider reconciliation and step-up restricted receipt references. Passed 114 root, 25 storefront, one new PostgreSQL integration and gateway admin browser regression. Provider calls simulated. Real submission is unverified.

## 2026-12-15 | PAY-10 settlements

PAY-09 pushed as c330698. Used the existing gateway transport and ledger to match statement entries. Two PostgreSQL operations suites passed including concurrent Stripe fixture import, refund debit, conflict rejection, PayPal duplicate detection and authorized ledger output. No actual payout or external transfer.

## 2026-12-15 | PAY-11 essential health

PAY-10 pushed as b6c4985. Added essential operator checks with bounded status and measured latency. Three PostgreSQL operations tests passed. No real provider probe was run.

## 2026-12-15 | PAY-12 transactional notices

PAY-11 pushed as 3675e08. Four operations integrations passed including concurrent acknowledgement. No external messaging.

## 2026-12-15 | PAY-13 staff controls

PAY-12 pushed as 132ecf1. Extended staff attribution and permission checks across sensitive routes, blocked gateway disconnection on authorized payments, added private fail-closed behavior and retention. Six operations integrations, twelve prior payment integrations, 114 root, 25 storefront and the gateway browser passed locally. Credentials have not been provisioned externally.

## 2026-12-15 | PAY-14 payment reporting

PAY-13 pushed as bb6cd77. Seven operations integrations passed. Duplicate events counted once and partial refunds, resumed attempts, empty currencies and invalid windows were tested.

## 2026-12-15 | PAY-15 local acceptance and earlier phase corrections

PAY-14 pushed as ded828e. Final local runs passed 114 root, 25 storefront, 20 payment tests, three PostgreSQL tests, local copy, production storefront build, HTTP smoke and two-width accessibility. Edge covered restricted actions, staff credential clearing, reports, health, disputes, reconciliation, notices, existing gateway, refund, customer and simulated checkout screens. The connected Medusa and Payload stack passed with checkout off, including restore and outage recovery. Preserved prior disposable catalogs and CI databases with _preops suffix.

After the connected run the native manual receipt fixture initially failed on a missing table. The fixture now initializes the current draft schema. Medusa build and native runtime passed with line snapshots, credit amounts, independent receipt approval and single capture across concurrent retries. No live funds or external accounts used. All four dependency gates passed with five remaining moderate Payload findings. These are local results across the batches, not four hosted workflows on one commit.

## 2026-12-15 | Product administration handoff

PAY-15 local batch pushed as f7a9d9d. Prepared docs/product-roadmap.md and verified twenty ordered phases. No product implementation or deployment in this batch. External sandbox acceptance and unimplemented alternate refund destinations remain open.

## 2026-12-15 | PROD-01 identity comparison

Base 7892875. See [field map and mismatch report](product-identity.md). Disposable local comparison blocked 32 of 48 variants for missing Payload identity. Write guard tests, 116 root tests and 20 payment integrations passed. No schema or runtime changes. Revert this commit to remove the diagnostic. No hosted runs on the base and external acceptance stays open.

## 2026-12-15 | PROD-02 identity migration

After 53b4717, created disposable wearable_product_ci and wearable_editorial_ci copies of catalog and Payload. Four missing pages added as test-only fixtures in the latter. With STACK_CI_TEST=true and loopback PG variables run node scripts/product-backfill.mjs for transactional dry run, then --apply-copy for the copy only. db/product-identity.sql adds versioned product, variant and localized document keys. First commit inserted 6/48/6, replay 0/0/0. tests/product-map.integration.mjs passed before and after commit including conflict, rollback, counts, revision totals and checksums. Roll back before commit or restore the pre-migration database copy after commit. Original sources and private read path unchanged. Root 116 and storefront 25 passed. No hosted or external acceptance.

## 2026-12-15 | PROD-03 scoped proposal access

After 7f7a126. Added product-workspace.sql proposal and history tables alongside identity initialization. See product-identity.md for staff configuration. The API integration test denied invalid staff, wrong object, reader edits and unauthorized costs. Concurrent edits produced one success, one conflict and one attributed change. Root 116, payments 20, storefront build and admin syntax passed. Production audits found five Payload moderates and zero high or critical across four packages. Revert code and retain proposal/history tables for recovery. Grants for future actions still require endpoint tests as implemented. No external acceptance.

## 2026-12-15 | PROD-04 mapped product list

After 6a44465. /admin/products adds server-side scoped search, filters, finish schematics and stable pagination with browser history. Prices are draft or reference USD and stock remains unknown. No new schema. Root 116 and all three product integrations passed with PRODUCT_BROWSER=true, including Edge at 390px, search, back navigation and denial. 500 identical titles across 20 pages returned 500 unique IDs in 290 ms, 360 ms on repeat including assertions. Run node --test --test-concurrency=1 tests/product-*.integration.mjs on mapped copies. Revert this batch for the preceding admin UI. Connected stack retry pending after Medusa readiness timeout. External acceptance open.

## 2026-12-15 | PROD-05 private physical product editor

After df2fd01. Medusa createProductsWorkflow issues native draft IDs. Added product_creation requests, structured proposal editing, SEO preview and diagnostics, duplication and proposal archive. See product-identity.md for configuration and copy recovery. Revert code, disable the write credential and retain draft and audit data. Native Medusa typecheck, build and HTTP test passed with replay, fresh IDs, no channels and no copied cost or handle. Mobile Edge edit and all three catalog integrations passed. Root 117 and payments 20 passed. Native payment sync passed including authorization, void, refund replay and one capture. Earlier connected stack retry passed with backup restore after cold startup timeout, before this editor batch. Payload localization, cross-provider activation, full recovery and final same-commit acceptance remain open. No external results.

## 2026-12-15 | PROD-06 native draft variant matrix

After bdee8d4. Added native variants on creation, explicit retirement and option edits as proposals, SKU and normalized GTIN reservations in variant_proposal_key, MPN and schematic overrides. Existing native IDs are required. Legacy GTIN edits use the same lock. Root 118, PostgreSQL 3, local copy 1, three product integrations including mobile matrix inspection and real Medusa HTTP test passed. Two tea sizes received native IDs. Duplicate combination, missing variant and bad check digit rejected. Option edits retained IDs. No order writes. Schema rollback by restoring disposable pre-batch copy, retain draft and key tables for investigation. Adding variants to existing drafts, authorized original media and applying proposed edits at activation still open.

## 2026-12-15 | PROD-07 price comparison and proposals

After b94192f. Native region, list and price read with variant identity checks, minor units, explicit free policy, restricted cost, comparison and price diff. No schema change. Revert code to roll back. Medusa build and HTTP pricing test, 119 root tests, browser and database integrations passed. Compared 48 private quotes against their catalog projections and native base prices. All 48 native prices differ because test-commerce-ci.ts deliberately uses USD 12.34. Preserve that fixture and keep activation blocked. Price proposals stay separate until activation. Native price list creation, promo schedules and rendered parity on approved content remain open.

## 2026-12-15 | PROD-08 stock observations

After 278f6ca. Native product stock endpoint, inventory tab, link to stock reconciliation and stock_observation history. Unmanaged, missing and ambiguous records do not promise stock. Medusa build, 120 root tests, mobile browser and catalog tests passed. Native HTTP verified one location and zero available for each of 48 fixtures. test-product-stock-ci.ts raced reservation with native stock edit, released reservation twice and checked stock and reservation totals before restoring zero. Revert code and preserve observations for rollback. Snapshots only describe observed changes. A full staff adjustment audit and write workflow remain open. No external acceptance.

## 2026-12-15 | PROD-09 private media review

After 9ebedb2. Added Payload product_records migration on a disposable copy and promoted already installed Sharp to direct dependency. Typecheck, production build, real Payload integration, 120 root tests, mobile and PostgreSQL products passed. Rights, duplicate detection, derivative dimensions, EXIF removal and restoration documented in [acceptance register](product-acceptance.md). Four production audits remain at five moderate in Payload only. Revert admin and provider code together, retain private originals and restore from wearable_payload_preprod09 on the disposable setup if required. Missing image presentation and visual reviewer previews still open.

## 2026-12-15 | PROD-10 localized editorial revisions

After 50aafa8. Reused private product_records, no schema changes. Language tab and immutable Payload revisions keyed by native ID, locale and operation. Empty and untranslated values differ. Payload build, private integration with German revision, 121 root tests and three catalog integrations passed. Blocked self-links, invalid markup and skipped heading levels. Roll back code and preserve immutable content for reconciliation. Editorial records remain drafts. No external acceptance.

## 2026-12-15 | PROD-11 route reservations

After e8f08d7. Added product_route and product_route_event, private preview of current and prior paths. Competing edits produced one winner. Legacy path retained, reserved names refused, earlier slug restored and all redirects resolve directly. Root 121, four catalog integrations including browser, native Medusa test passed. Reapply an owned previous slug at the current revision to roll back. This does not reroute storefront traffic. Private activation and rendered redirects open.

## 2026-12-15 | PROD-12 metadata previews

After a4b6b2a. Shared resolution for inherited, overridden and social fields, approximate mobile and desktop previews, escaped server head and duplicate metadata, copy and topic warnings across unarchived proposals. Root 123 and four catalog integrations passed. No migration, revert code to roll back. Next.js rendered parity and review of active localized pages remain open.

## 2026-12-15 | PROD-13 discovery policy

After 34d5a78. Added intended robots controls under SEO grants, default parent or separate variant candidates, private HTTPS origin checks, reciprocal alternates and redirect exclusion. No schema changes. Revert code and leave private noindex in force. Root 125 and four catalog integrations passed. PRIVATE_PRODUCT_ORIGIN must be a trusted HTTPS .internal origin, absent by default. Unknown observed indexing stays null. Approved cross-page targets await activation records, actual rendered canonicals remain open.

## 2026-12-15 | PROD-14 schema projection

After 0990a08. Private Schema tab shares product, group and breadcrumb projection with visible variant data. No seller configured. Unverified offers, ratings and reviews omitted. 200 disposable two-variant schema cases ran in 30 ms including assertions, no external validator. 126 root and four product integrations passed. Revert code for rollback, no migration. Legacy fixture schema remains on its old read path until rendered parity.

## 2026-12-16 | PROD-15 collection and link navigation

Base ea12ccf synchronized. Added scoped category, collection and brand navigation, related and suggested links, orphan depth and cycle diagnostics. 128 root tests including 1000 bounded facet URLs passed, four product integrations passed with mobile Edge keyboard activation and HTML breadcrumb anchor check. No migration. Revert code for rollback. Storefront crawlable rendering depends on PROD-19. Hosted runs absent on base.

## 2026-12-16 | PROD-16 readiness, private previews and fixture price parity

After c93df7a. Product feeds tab now reports per-locale issues and owners, feed and private sitemap candidates. No external calls. Ran product-parity-ci.ts with the Medusa update workflow only on the disposable product copy. Native HTTP integration compared 48 admin projections with storefront quote logic and found zero price discrepancies. 129 root tests, four catalog integrations and native draft test passed. No schema changes. Revert code and restore paired fixture copies to roll back. Activation must recheck all gates.

## 2026-12-16 | PROD-17 bounded batch editing

After e69391c. Added product_batch replay receipts, API, selected-row changes, mapped CSV import for existing IDs, field diffs and restricted CSV export. 1000 mapped updates ran in 5342 ms inside a disposable transaction. Replayed without extra history. Stale revision, unsafe cell, duplicate identity, and denied export tested. Root 129 and four admin integrations passed. Revert code and preserve batch receipts for recovery. New product creation remains the separate native workflow.

## 2026-12-16 | PROD-18 private activation and reconciliation

After 0cc098b. Added product_release queue, scheduled private review, independent approval, retries, editorial restore and History controls. Medusa workflow updates title and private revision on a draft without publishing, Payload stores the approved content and gallery. Prior projection retained until both confirm. Real provider builds, 129 root tests, four admin integrations and interrupted activation test passed. Dropped the HTTP acknowledgement after Payload committed, reopened the store, reconciled and replayed. One Payload identity, one active projection and two attempts observed. See product-operations.md for recovery. Native price and stock changes remain independent of editorial restore.

## 2026-12-16 | PROD-19 authenticated Next.js rendering

After c70172a. Added private no-store product and collection routes. Provider failures return 503, missing pages 404, withdrawn pages 410. Native tea family seeded on disposable copy using product-family-ci.ts with Weight options and separate price and stock. Verified real Next HTML in Edge at 390 and 1280 pixels, private authentication, noindex, one-hop redirect, matching revision, metadata, canonical, schema, image, keyboard navigation, USD 399 ring and USD 8 and 12 tea variants. Root 129 and storefront 25 passed. Revert route code to remove the preview, no schema changes. No public publication or external acceptance.

## 2026-12-16 | PROD-20 connected rehearsal

After f559126. Private two-family test repeated with zero selected axe WCAG violations on the product page. Local navigation 210 ms at 390px and 143 ms at 1280px in this run. Full backup and data checksum comparison passed separately for wearable_product_ci, wearable_medusa and wearable_payload. All 20 payment regressions passed. High audit gates passed, four new moderate Medusa findings from nested semver and five Payload moderate. See product-operations.md for roles, setup and rollback. No schema changes. Hosted and external acceptance open.

## 2026-12-16 | PROD-21 SEO analysis and evidence

After 4f8f744. Advisory length, topic relevance, repetition, compatibility and alt quality checks now use the shared versioned service. Added product_checks and editorial_exception, warning acknowledgement and rejection of integrity exceptions. 130 root and four admin integrations passed including PostgreSQL acknowledgement and blocker refusal. Revert code and retain evidence for rollback. No ranking or keyword metrics inferred.

## 2026-12-16 | Dependency follow-up after 337882b

Scoped the nested Rushstack semver override to the existing 7.8.6 version. Retained unrelated platform lock entries. npm ci --dry-run and Medusa build passed, Medusa production audit now reports zero. No schema or provider state changes. Revert package and lockfile together to undo.

## 2026-12-16 | PROD-22 SEO and Discoverability

After 3ca59f9. Added /admin/seo with scoped issue records, timestamps, category and topic review, intended versus observed status, evidence, field actions, selection for bulk metadata, route history and private sitemap and robots views. Four PostgreSQL and admin integrations passed including mobile dashboard filter and revision navigation. Revert code to remove this view, no migration. Field data and submissions remain disabled.

## 2026-12-16 | PROD-23 local technical inspection

After 9030bd6. scripts/product-inspector.mjs accepts mapped active IDs and fixed loopback origins only. Added product_inspection data and Performance and SEO views. Authenticated Edge verified HTML, robots, metadata, schema, anchors, image dimensions, revision and no-store. Product page lab LCP 280 ms at 390px and 196 ms at 1280px, CLS 0 and executable JS 0 bytes in both, single local run. No field data. Four admin integrations passed. Preserve reports when reverting code.

## 2026-12-16 | PROD-24 optional provider reports

After de5a7a2. Added SEO-scoped Analytics and separate opt-in reads for page performance, inspection, merchant status and field metrics. No migration. 131 root tests and four product integrations passed. Only injected fixture responses exercised the contracts. No external report, submission or merchant account access. Disable by omitting PRODUCT_EXTERNAL_READS or revert code.

## 2026-12-16 | PROD-25 templates, filters and saved views

After 07e8a1a. Added product_presets with actor isolation and optimistic versioning plus check summaries. Template allowlist excludes prices and identifiers. Added column selection, saved filters, readiness, inventory confidence and stale content queries. Native observed stock confidence expires after five minutes. Root 131 and four admin integrations passed, including stale template conflict, scope, 500-row pagination and mobile operations. Keep preset history when reverting code. Final specification audit and consolidated run follow.

## 2026-12-16 | PROD-08 gap correction after c9c36a8

Added product_adjustment receipts, absolute count action and native Medusa inventory workflow. Real tea fixture denied unauthorized count, confirmed adjustment, rejected stale count, replayed without another change and restored original stock. Medusa typecheck/build and connected activation and SSR tests passed. This concurrent browser run returned unavailable mobile LCP, desktop 416 ms. Never interpret missing samples as zero. Revert UI and provider code together and preserve counts and receipts. The separate connected legacy suite passed including backup recovery before this correction.

## 2026-12-16 | PROD-22 | Scoped topic map and operational counts

The dashboard now groups normalized primary and secondary topics, links each assignment to the editor and labels overlap as a possibility. It counts blockers, warnings, unchecked products, historical redirects and archived paths within the staff scope. The local authenticated 390 px browser exercised the scoped map, issue filter and editor link as part of the five passing product database suites. No migration or external keyword source. Revert the paired dashboard and response changes together to roll back.

## 2026-12-16 | PROD-03 through 10, 16, 24 and 25 | Editor and provider corrections after a87dee4

Added idempotent product_edit_request records, category_event decisions and expiring product_search_observation rows. Category archival requires unscoped merchandise and approval grants. Editorial conflicts now offer explicit field selection against the latest revision. Payload supplies a restricted WebP crop for review. Native Medusa extension uses product-specific option links, preserving previous values. Price windows create native draft lists only. The first test exposed an option value without the necessary product link. The corrected workflow passed real variant expansion, one-list replay, draft state, conflict and 48 quote comparisons with zero discrepancies. Both provider builds, Payload original and crop checks, 134 root tests and local mobile conflict handling passed. Category archive, replay, scope, restore and a 1000-row import passed in a rollback transaction. Reporting filters rejected stale or unauthorized fixture observations. No external reads. Preserve event and request tables on rollback and reconcile native draft IDs before any retry. Connected output verification follows.

## 2026-12-16 | PROD-19 and 23 | Connected rendering and provider outage rehearsal after b8394d2

Next production build and local connected test passed. Approved structured sections and social tags rendered with no unapproved text, current Medusa prices and matching metadata and JSON-LD. The inspector now checks visible SKU, amount and availability for every released variant. Unknown paths, one-hop 308, reversible withdrawal 410, image service loss and commerce service loss returned expected results. Release survived a missing Payload acknowledgement, reopening and replay. Active category archival was denied. Edge axe and keyboard checks passed at 390 and 1280 px. Local LCP 2036 and 400 ms respectively, CLS 0 and executable JS 0 bytes. Root 134 passed. Windows cold-start waits are extended for disposable provider runs. Revert rendering and inspector together if needed, leaving approved snapshots and provider data intact.

## 2026-12-16 | PROD-26 | Independent offline stock fixture

On a333d1b the connected run legitimately left a verified five-minute stock observation. The offline test expected unknown before a new read. It now isolates its child process from the native provider and reads the scoped product first. Stock assertions remain strict. All five product PostgreSQL suites then passed, including mobile conflict resolution, import replay (10557 ms for 1000 updates) and 500-product pagination (405 ms). No runtime or database change. At a333d1b the root 134, storefront 25, payments 20, PostgreSQL 3 and copy 1 tests passed. Four production dependency audits passed the high gate, with five moderate Payload transitive findings remaining.

## 2026-12-16 | PROD-26 | Native order snapshots and competing activation workers

A rollback-only test proposed a SKU change and archived a referenced product. It verified unchanged Medusa line fingerprints and rejected a subsequent edit. The connected release test authorized a future tea revision, rejected a conflicting edit, advanced only that receipt in the disposable database and ran two workers concurrently. Exactly one activation attempt succeeded. The separate ring release recovered a dropped Payload response on attempt two. Authenticated Next checks passed on both families, including unknown, redirected, withdrawn and unavailable paths. The repeat lab run reported LCP 1400 and 944 ms, CLS 0 and zero executable page JS at 390 and 1280 px. Payment, payment operations, gateway, customer, accessibility and smoke browser scripts all passed. No live or hosted tests.

## 2026-12-16 | PROD-04 and 09 | Scoped catalog covers after 80d3219

The product table loads the smallest verified primary WebP for visible rows. The read API checks object scope and serves only the derived image. Original rights evidence and source bytes remain restricted. A concurrent test attempted the occupied Payload port. Its isolated repeat passed against real Payload, including reader access, scope denial, image replacement and restoration. Five PostgreSQL product suites, mobile browser conflict handling and 134 root tests passed. Backup and restore produced matching full data checksums for wearable_product_ci, wearable_payload and wearable_medusa. No schema change. Revert the table, search, workspace and API files together for rollback.

## 2026-12-16 | PROD-15, 22 and 26 | Private failure history and contextual suggestions

The dashboard lists recent 404 and 410 groups and links registered routes to their scoped products. The product_route_failure migration aggregates unknown paths under one empty key without storing arbitrary URLs. Reporting failures cannot override the private HTTP response. Related product suggestions now identify sizing guides, compatibility and comparisons in approved content. Root 134 passed, including 200 schemas and 1000 facet cases. All five PostgreSQL suites passed, including scoped reporting and anonymous-path redaction in a rollback fixture, 1000 revisions in 8742 ms and 500 products in 383 ms. Keep the counter table on rollback and revert its readers with the writer. Connected browser repeat follows.

## 2026-12-16 | PROD-26 | Local evidence and specification review at 1fadf3d

Updated product-acceptance.md against both specifications and linked the implementation batches in product-roadmap.md. The local candidate passed 134 root, 25 storefront, three PostgreSQL, one database copy and 20 payment tests. All six browser scripts, native payment synchronization, full-stack-ci, dependency inventory and all four high severity audit gates passed. Five moderate Payload toolchain findings remain. The first full-stack checkpoint at a333d1b failed the Medusa assertion without a conclusive cause. A measured retry passed with 48 matched variants, followed by the uninstrumented pass at 1fadf3d. No provider or storefront source changed since their production builds. These are local results only.

The five product suites passed with 500 mapped products over 20 pages in 383 ms and 1000 transactional updates in 8742 ms. The root corpus covered 200 schemas in 40 ms and 1000 facet URLs in 27 ms. Two unrelated families exercised real private Medusa and Payload revisions, one scheduled worker race and a deliberately lost acknowledgement. Fresh Edge lab LCP was 2472 and 1044 ms, CLS 0 and executable JS 0 bytes at 390 and 1280 px. The diagnostic store contained one aggregate group for five unregistered requests and one registered 410. Product, Medusa and Payload full restore checksums all matched. A separate loopback instance migrated cleanly, seeded twice and passed original native inventory, cart, order and fulfillment tests. The stock race used an explicitly reset baseline and restored it through Medusa. The extra instance was stopped.

Retain private noindex, authentication, inactive draft promotions, disabled fees, live payments and hosted CI. Do not infer external sandbox or public release acceptance. Review gates and rollback instructions are in product-acceptance.md and product-operations.md. PR 32 stays open. Next review requires authorized provider data and independent review of assets and claims.

## 2026-12-17 | SF storefront foundation candidate (private review patch)

Base `a30075d`. Isolated the legacy fixture catalog at `/reference`. The Next homepage reads up to three approved native catalog entries only after private Basic authorization; authenticated `/collection` and new `/browse` display released products, scoped prices, inventory and approved primary-media links. `/browse` supports bounded q/category/stock filters, price/name sorting and stable paging without expanding the SEO facet allowlist. Native product page keeps canonical, noindex, JSON-LD, current prices, variants, authentication and withdrawal/redirect handling; uses a responsive layout and protected image-size/format requests. No cart or order mutations, live payments, publishing or migration introduced.

Local Node 24.24.0 tests on a connector-materialized source snapshot: 137 root and 32 storefront passed, including new browse, auth, fail-closed, dynamic home and responsive derivative checks. `git diff --check` and JS syntax checks passed. Offline npm install failed because locked dependencies were not cached; browser runtime executable was missing. Next production build, full browser accessibility/visual review, connected Medusa/Payload, payment integration and hosted CI remain unverified. Source is prepared for review only, not pushed. See storefront-roadmap.md for limitations and rollback.

## 2026-12-17 | SF-07 variant and gallery candidate; SF-08 adapter groundwork

Added private server-rendered variant selection (native recorded price and availability), gallery navigation for approved active-release primary/detail/decorative assignments, variant scoping and revision-bound media URLs. Source asset IDs remain behind the CMS; invalid positions, duplicate controls and stale image revisions fail closed. Canonical metadata and disabled checkout remain.

Added an unwired disposable-only native Medusa cart HTTP adapter. It requires explicit loopback/test flags and restricted variant IDs, validates cart ownership/scope and native offer/visibility/price checks, and accepts absolute quantities instead of browser prices. No customer cart endpoint, durable cart mapping, publication, payment or order completion was added. Native response compatibility and ambiguous write reconciliation require real disposable acceptance; see storefront-roadmap.md.

Local Node 24.24.0: 144 root and 33 storefront unit tests passed, including mock native cart operations and gallery regressions. Full Next build, connected Medusa/Payload, payment integration, browser and hosted CI remain unverified because the dependency cache, browser and disposable stack are unavailable in this environment. No credentials, assets, production settings or database changes are included. Push is subject to remote branch lease verification; keep PR 32 in draft and skip hosted CI.

## 2026-12-17 | SF-08 and SF-09 | Persistent signed-in test cart

Based on `2869a55`. Added private variant add, quantity, removal, subtotal and account navigation. Cart access requires the local test flags, private preview credentials and a valid encrypted customer session. PostgreSQL stores the customer mapping, revision and pending intent. The native adapter checks the requested channel, inventory, calculated price, region and customer relation. Ambiguous writes stay blocked unless a read confirms the expected result. No public services, merchant catalog changes, external credentials, order completion or payment activation.

Local Node 22.24.0 results on a connector-materialized snapshot with the project lockfiles. 146 core, 37 storefront, 4 cart database, 3 PostgreSQL and 20 payment tests passed. The Next and Medusa builds passed. The customer migration ran twice on a clean disposable database. The connected Chromium run used local Next, admin, Medusa, PostgreSQL and Redis with a synthetic active release and disposable channel. It verified session persistence, isolation, add, update, removal, overstock, stale forms and cross-origin denial. The cart had zero axe violations under the selected WCAG tags and no horizontal overflow at 390 and 1280 pixels. A separate withdrawal test suppressed stale prices, allowed removal and rejected re-add. Earlier failures exposed loopback URL normalization and an opaque form Origin. Exact Host and Origin comparisons plus a same-origin referrer policy on cart-enabled HTML passed the repeat.

Dependency inventory and four npm audits completed with zero high or critical findings. Five moderate findings remain in the Payload toolchain. No connected Payload media, hosted CI, real seller data, external payment acceptance or public release was tested. Next work covers trusted delivery and tax quotes, then idempotent cart-to-order conversion in the sandbox. See storefront-roadmap.md for local setup and rollback.

## 2026-12-17 | rogercms staff applications

Reworked the staff sign-in and commerce workspace, grouped navigation, catalog statistics, integration status and editorial screens. The Payload login, home and editor dashboard share the white theme, wordmark and gradient headings. Rogercms.com is display text only. Storefront branding and DNS are unchanged.

Local Node 22.24.0 checks passed for the Payload import map, TypeScript, database migrations and production build. Chromium verified editor sign-in and CMS desktop and mobile layouts. Run `node scripts/verify-admin-ui.mjs` after installing root and storefront dependencies. Set `ADMIN_TEST_BROWSER` to a Chromium executable if Chrome is unavailable. It launches its own disposable SQLite service. The admin check covered invalid authentication, editor and reader sessions, navigation, search, protected edits and viewport widths 390 and 1420. After adding focus to scrollable table regions, the selected axe checks reported zero violations on the tested admin views.

## 2026-12-17 | Independent storefront catalog

Added a standalone loopback reader, restricted PostgreSQL views and separate authorization for approved Payload derivatives. Node 22 tests passed with a disposable Medusa product, generated test swatch, Payload, Redis and PostgreSQL. Direct access to proposals and releases was denied for both limited roles. The reader could not query sessions and the customer role could not query the release view. The connected media test denied seven other actions, unapproved content and wrong-product access. No hosted migration or credentials were used.

The storefront health check returned released-products with the staff server off. A Chromium 133 run timed out waiting for customer sign-in. The same connected cart script passed in Chromium 158 with the secure cookie checks intact, including quantity changes, isolation, re-login, stale and cross-origin rejection, removal and both viewport checks. Older browser compatibility remains unverified.

## 2026-12-17 | SF-10 | Owned cart estimates

Added optional delivery and tax estimates to the authenticated disposable cart. Tests cover server prices, form restrictions, session and origin checks, throttling, missing rates and changes while a quote is in flight. Shippo and Stripe Tax responses were simulated. No external acceptance, live payments or orders.

Local results for the combined development snapshot were 148 root tests, 41 storefront tests, 4 cart integration tests, 3 PostgreSQL tests, 20 payment tests and 1 CMS image permissions test passed. Storefront and CMS builds passed. Four npm audits returned zero high or critical findings, with five moderate findings in the Payload dependency tree. Hosted CI is skipped. Next, verify provider sandbox responses, create exactly one sandbox order on repeated submission and confirm its handoff to order administration. No release, payment activation, DNS or hosted service changes.

## 2026-12-17 | Separate rogercms admin screens

Each sidebar destination has a direct URL. The signed-in workspace mounts one screen at a time and loads data for that screen. Overview shows catalog statistics and connections. Products has a separate list, create, edit and duplicate flow. Payment settings, transactions and the ledger open separately. Old section bookmarks resolve to the new paths. Refresh requires sign-in again and product access still requires a scoped credential. The session token is never written to the URL or browser storage.

Local Node 22 checks passed for 148 core tests, 41 storefront tests, the production storefront build, 20 sandbox payment tests, 4 cart database tests, 3 PostgreSQL tests on a clean disposable database and the scoped product API integration test. The previous PostgreSQL fixture contained prior revisions and ledger rows. Chromium covered desktop and mobile navigation, history, reload, draft warnings, accessibility scans, customer permissions, SKU search, product conflict resolution, gateway settings, transaction details and payment operations. The separate local storefront, catalog, Payload and Medusa cart check passed with the admin offline. These tests used disposable data. Hosted CI, external gateway approval and production release remain separate. No service was deployed.

## 2026-12-17 | Open the current local admin

Run `npm run admin:open` from this checkout. The command binds a new local port and prints the Products URL. On Windows it also asks the default browser to open that address. Keep the terminal running and match the port on the sign-in page to the printed URL before using that terminal's session token. Use Ctrl+C to stop this process. The standard `npm run admin` command still defaults to port 4174.

Inactive screens now live in an inert template outside the workspace. Only the selected screen is mounted, and inactive forms remain absent even with scripts disabled. The default SQLite file path now uses the native filesystem path, including drive letters and spaces.

Verified locally on Node 22 with a separate listener already using 4174, a checkout path containing spaces and a disposable SQLite database. In Chromium the printed URL opened Products directly, and navigation, refresh, reader restrictions and accessibility checks passed. Also passed 149 core, 41 storefront, 20 payment, 3 PostgreSQL, 4 cart and 1 product API tests, the storefront build and product, customer and sandbox payment browser checks. The Windows browser launch itself and the user's active server were not accessible from this Linux workspace. No hosting change.

## 2026-12-18 | Compact rogercms workspaces

The admin and Payload CMS use 12px interface text, 14px headings and pill-shaped header actions. Products pairs the catalog with staff access, saved views and batch tools. New and existing drafts have separate editor routes with live desktop, mobile and social previews. Editorial metadata, media, SEO checks, variants and margin tools use responsive grids. The phone layout stacks fields and labels product values in each row. Payload groups Content and Team access and places supporting fields beside the primary form.

Local Node 22 verification passed for 149 core tests, 41 storefront tests, 20 sandbox payment tests, three PostgreSQL tests, four cart database tests, the product API and browser flows for customers, payment operations and gateway settings. Storefront and Payload builds passed. Chromium checked the admin layout, form actions, reader restrictions, navigation and automated accessibility scans. Payload sign-in, dashboard shortcuts and editor layouts passed at desktop and phone widths. The connected disposable cart timed out at sign-in with Chromium 133 and passed on Chromium 158 with cookie and cross-origin protections intact.

Four dependency audits found no high or critical findings. Five moderate findings remain in the Payload dependency tree. Hosted CI and external payment acceptance remain pending. This update makes no release, payment activation, infrastructure or DNS changes.


## 2026-12-30 | Security remediation branch

Created `security/remediation-2026-12-30` from `dev/full-stack-integration` after explicit user authorization to push to this public repository. No merge, deployment, DNS change, live payment activation, or production migration is authorized.

Remediation work: customer checkout polling is being changed to read-only provider inspection; only verified webhook processing persists provider payment state. Product media identity is being signed by the trusted server, with approval permission bound to the action and the source uploader barred from self-approval. Login throttling is being extended with trusted-proxy-aware IP buckets. PostgreSQL RLS is being introduced as a service-only policy for the private application schema, with production startup rejecting superuser/BYPASSRLS runtime credentials. Admin shell access and static source protection are being tightened.

Verification status: connector-based source edits only at this point. No local checkout or automated test execution is available through the GitHub connector. Do not claim runtime acceptance until the branch is checked out and the root, storefront, PostgreSQL, Payload-media, and payment suites pass against disposable test services. Hosted CI remains intentionally skipped per repository instructions.

## 2026-12-31 | Security remediation branch
Security work is isolated on `security/remediation-2026-12-30`, based on `dev/full-stack-integration`. The branch includes admin route/session protection, read-only customer payment inspection with webhook-authoritative state changes, signed Payload media actor/action assertions with no-self-approval, per-email and optional trusted-proxy IP login throttling, and forced service-gated RLS for the existing `wearable_draft` schema. Follow-up hardening replaced process-local admin sessions with eight-hour HMAC-signed HttpOnly cookies so sessions validate across replicas sharing the same access token; private-mode cookies are Secure and the origin guard accepts same-host HTTP/HTTPS only.

Latest security branch head at the time of this entry: `32b3634b678b2fa9dea63e52714958e15026227d`. It was four commits ahead of `dev/full-stack-integration` at `533a2770664f19ed66dd7ac1e253a5151458aa7a`, with no commits behind. No merge or deployment was performed. GitHub status/check-run APIs returned zero checks because commits use `[skip ci]`, as required by the repository's current public-repository/CI policy. A local checkout attempt was blocked because this execution environment cannot resolve `github.com`; therefore no root, storefront, payment, PostgreSQL or Payload runtime tests are claimed. Static source review only. Before any deployment, run the documented suites on a disposable stack, verify the shared `PRODUCT_ASSET_IDENTITY_SECRET`, trusted proxy hop count, PostgreSQL role and RLS behavior, and complete bundle/live-route scans. Production migration and deployment remain separately gated.


## 2026-12-31 | Security static-review follow-up

Additional source review found and corrected three issues before any deployment: the signed-session regression assertion still expected the removed process-local session map; the Payload media integration test contained a literal escaped newline that broke JavaScript syntax; and the private deployment environment template contained literal escaped newlines instead of separate variable lines. The Payload service-origin allowlist also contained over-escaped dots, which rejected valid `*.railway.internal` hosts; this is now a dedicated helper with regression coverage for private Railway, public-host rejection and disposable loopback behavior.

Current branch head: `26ee8e0912d3e8d89cdf71585daef690d922365a`, nine commits ahead of `dev/full-stack-integration` at `533a2770664f19ed66dd7ac1e253a5151458aa7a`, zero behind. These corrections were statically reviewed only; no runtime test result is claimed. No merge, deployment, or hosted database migration was performed. Full disposable-stack verification remains a release gate.


## 2026-12-31 | Security review continuation

Follow-up review fixed the private Payload hostname allowlist so valid `*.railway.internal` service names are accepted and public hosts remain rejected. A focused helper and regression cases now cover Railway, public-host rejection, and the explicitly enabled disposable loopback test case. The private deployment environment template was repaired to contain actual separate variable lines. The media integration test's accidental literal escape was removed, and the signed-session regression test now checks the HMAC verification path rather than the deleted in-memory map. The trusted-proxy test now includes a forged leftmost X-Forwarded-For value to verify the configured trusted-hop selection. Unused admin-server crypto import removed.

The customer login limiter also requires the `customer_login_limits` table in the customer-authentication database. This is now explicitly documented as a separately approved migration prerequisite; the existing migration helper is disposable-local-only and must not be used against production.

Latest functional-code head: `40164e5af4ed21838b6bceaa769cde427f92b412`, twelve code commits ahead of `dev/full-stack-integration` at `533a2770664f19ed66dd7ac1e253a5151458aa7a`, zero behind. The subsequent commits on this branch are documentation-only. No automated checks are configured on these commits because of the repository's `[skip ci]` instruction. Runtime verification remains unperformed; these are source-level corrections only. No merge, deployment, or hosted migration.
