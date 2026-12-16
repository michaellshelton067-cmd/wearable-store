# PROD-01–26 | SEO-native product administration

Implementation plan, not a release record. Normative requirements: [Product module specification](PRODUCT_MODULE_SPEC.md) and [SEO-native specification](SEO_NATIVE_SPEC.md). These govern every phase; the table is not a substitute for either specification. Start from [the product requirements](ECOMMERCE_ADMIN_SPEC.md), [current readiness constraints](seo-merchant-readiness.md) and [the payments handoff](payment-roadmap.md). This plan does not restart general V71–V100 work or authorize publication.

## Ownership and first release

Build inside the authenticated admin under /admin/products. Make search presentation, content quality and URL consequences visible while editing the product. Keep the reusable core independent of the private client profile.

- Medusa owns product and variant identities, sellable options, channels, prices, reservations, stock and order snapshots. Use native workflows. Never rewrite a historical order when a SKU changes.
- Payload owns localized descriptions, approved media associations and editorial revisions. Link to Medusa IDs. Keep private rights records and internal notes out of storefront data.
- PostgreSQL holds proposed changes, revision checks, review decisions, URL reservations, synchronization results and audit records. Extend existing draft and editorial stores. A pending write does not make a value authoritative.
- Next.js reads a validated revision of approved content plus current verified commerce data. Keep noindex, robots exclusion and private access throughout this plan. No public sitemap, merchant account connection, DNS change or paid service.
- Preserve the current six finish pages and 48 SKU fixture as regression coverage. Test a second unrelated product family with different options and no client branding. Do not hardcode fixture cardinality into new services.

## Delivery sequence

Each row is a separate reviewable implementation batch. Complete the prerequisites and demonstrate the acceptance check before advancing.

| ID | Depends on | Deliverable | Local acceptance |
|---|---|---|---|
| PROD-01 | Existing catalog | Map catalog, draft, Medusa, Payload and storefront fields. Produce a read-only identity comparison by product ID, variant ID, SKU and locale. | All existing variants accounted for. Missing, duplicate and ambiguous mappings block writes. |
| PROD-02 | 01 | Versioned identity map, migration dry run, backfill and rollback. Replace fixed catalog length checks with profile-specific expectations. | Run twice on a copy. Restore prior state and compare counts, revisions and checksums. |
| PROD-03 | 02 | Product access grants for read, commerce, content, media, price, approval, export and archive. Record actor and changed fields. | Deny unauthorized API calls, redact costs and test two editors racing on one revision. |
| PROD-04 | 02, 03 | Product list with status, thumbnail, variant count, price range, stock confidence and SEO issues. Add search by title, SKU, barcode and vendor with filters and stable pagination. | Filters survive navigation. Duplicate names and unknown stock remain distinguishable. |
| PROD-05 | 03, 04 | Create, edit, duplicate and archive products with persistent SEO inspector, topic and intent fields, structured editor and metadata fallbacks. Include category, vendor, type, tags, dimensions, shipping and typed attributes. | Duplicate starts as a draft with fresh IDs and no copied identifiers or channel publication. Referenced products can only be archived. |
| PROD-06 | 05 | Variant matrix with option combinations, stable IDs, SKU and GTIN checks, media overrides and explicit retirement. | Reject duplicate combinations and invalid check digits. Preserve existing variant and order references across option edits. |
| PROD-07 | 06 | Native price lists, regions, currency precision, comparison prices and cost visibility. Preview price changes with a before and after diff. | Compare admin, storefront and server quote for each fixture. Reject stale writes and unsupported precision. |
| PROD-08 | 06, 07 | Show location stock, reservations, availability, backorder policy and inventory history. Link adjustments to the inventory workflow. | Race a reservation against an edit. Never promise unverified stock. Cancel and reconcile once. |
| PROD-09 | 05, 06 | Authorized image library, ordering, variant mapping, crops, rights review, alt text and dimensions. Reuse product-media storage and Payload. | Block unapproved assets, strip internal metadata, exercise replacement and restore, test missing image fallback. |
| PROD-10 | 05, 09 | Localized titles, descriptions, specifications and related items with semantic heading and content validation. | Distinguish untranslated from deliberately empty fields. Reject unsafe markup and broken relationships. |
| PROD-11 | 06, 10 | Reserve localized handles, record URL history and preview redirects. Preserve existing compatible paths. | Race two slug edits. Reject reserved paths, collisions, loops and chains. Rollback restores routes. |
| PROD-12 | 10, 11 | Inline page title, description, social preview and duplicate-content checks. Show inherited values and overrides separately. | Match server-rendered metadata to preview, escape special characters and flag duplicates across active pages. |
| PROD-13 | 06, 11, 12 | Model indexable product and variant landing pages, canonical targets, locale alternates and query parameter policy. | Verify one canonical candidate per intended page, reciprocal locale mappings and no canonical pointing at an unavailable target. Keep previews private. |
| PROD-14 | 07–09, 13 | Replace fixture-specific structured data with a shared ProductGroup and Product projection. Add offers only with verified price, inventory, seller and URL evidence. | Compare JSON-LD to visible content. Omit unsupported ratings, seller claims and unknown offers. Test escaping and variant identity. |
| PROD-15 | 04, 10–13 | Collections, breadcrumbs, related product links, faceted navigation and orphan detection. | Flag unreachable products, circular relationships and unbounded filter paths. Verify keyboard navigation and crawlable links in local HTML. |
| PROD-16 | 07–15 | Unified readiness checklist per product and locale. Show blockers, warnings, field links and owners. Generate private feed and sitemap previews. | Deny approval for mismatched price, stock, rights or URLs. No preview sends requests to merchant or search services. |
| PROD-17 | 03, 06, 16 | Bulk import, diff preview, selected-row editing and restricted CSV export. Validate each field with the single-item rules. | Reject formula injection, duplicate identifiers and stale rows. Replay a batch without duplicate products or adjustments. |
| PROD-18 | 03, 16, 17 | Versioned workflow for review, approval, scheduled private activation, archive and rollback. Persist operation IDs and retries across Medusa and Payload. | Interrupt between provider writes. Reconcile before retry, keep the previous consistent view and prove one activation per revision. |
| PROD-19 | 14–18 | Next.js private product pages, preview authorization, cache invalidation, route recovery and monitoring. | Test stale cache, provider outage, redirected and removed URLs, no draft leakage, noindex and current price at checkout. |
| PROD-20 | 01–19 | Connected private acceptance, restore rehearsal, role matrix, operator guide and redacted handover. | Two product families, browser and accessibility tests, local performance comparison, security audit, full backup restore and payment regression. Document remaining publication gates. |

| PROD-21 | 12–20 | Shared SEO validation engine completion, topic overlap, content analysis and desktop/mobile SERP/social previews across all write paths. | Identical validation for API, editor, CSV and bulk; evidence and audited exceptions. |
| PROD-22 | 15–21 | Dedicated SEO & Discoverability workspace, bulk SEO, redirects, schema, orphan and metadata health. | Real issue records, filters, revision-safe fixes and no fabricated scores. |
| PROD-23 | 19–22 | Rendered-page technical inspector and local performance monitoring. | Authenticated HTML, status, canonical, robots, schema, SSR, links, image dimensions, cache, lab LCP/CLS and JS budget. |
| PROD-24 | 22–23 | Optional read-only Search Console, CrUX and Merchant Center adapter contracts; private feed validation and performance views. | Disabled without credentials; fixtures explicitly labeled; unknown distinct from zero; no external submission. |
| PROD-25 | 05–24 | Product templates, saved views, structured content completeness, bulk SEO and editorial workflow gap audit. | Verify every requirement in both specifications; implement missing local functionality and record deferred external checks. |
| PROD-26 | 01–25 | Consolidated product and SEO acceptance. | Two families, 500-product list, 1000-row import, 200 schemas, 1000 facet URLs, recovery, accessibility, security and payment regression; actual results only. |

## Review and recovery

Use disposable PostgreSQL and Redis plus the existing local Medusa, Payload and storefront harness. Each batch records a commit, schema changes, local results, outstanding external checks and a rollback procedure in agent-progress.md. Preserve the old read path until the new projection matches on the fixture. Reconcile by stable ID and revision after a timeout. Never infer successful publication from a submitted form.

For a fresh installation, start with PROD-01. Compare src/commerce.mjs, src/catalog-intelligence.mjs, src/postgres-drafts.mjs, src/seo-readiness.mjs, src/product-media.mjs and both provider adapters. Produce a mismatch report before proposing migrations. Keep the current staging services intact and PR 32 open.

## Local review checkpoint, 16 December 2026

See the [specification acceptance register](product-acceptance.md), [private operator guide](product-operations.md) and [development log](agent-progress.md). Local work through PROD-26 is recorded on dev/full-stack-integration. Review evidence against the two specifications before any release decision.

| Work | Development commits |
|---|---|
| PROD-15 through 17, discovery graph, readiness and import | c93df7a, e69391c, 0cc098b |
| PROD-18 through 20, activation, private Next rendering and restore | c70172a, f559126, 4f8f744 |
| PROD-21 through 23, editorial diagnostics, dashboard and inspection | 337882b, 9030bd6, de5a7a2, a87dee4, a333d1b |
| PROD-24 and 25, optional adapters, templates, editor and provider corrections | 07e8a1a, c9c36a8, c92f3c1, b8394d2, f6813e5 |
| PROD-26, stock confidence, order history, scheduled worker race and route diagnostics | 64f1728, 80d3219, 1fadf3d |

External acceptance requires independently authorized accounts and reviewed client material. Neither the local verification nor this checkpoint grants permission to publish, enable charges or start hosted workflows.
