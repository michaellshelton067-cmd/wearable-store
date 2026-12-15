# Product and SEO acceptance register

Local evidence only. Entries trace the two approved specifications. Partial means a remaining requirement or untested path prevents sign-off. The numbered roadmap governs implementation order. The commit log and [progress notes](agent-progress.md) give test context.

## Product administration

| Requirement | Evidence and remaining work |
|---|---|
| Private workspace and reuse | Partial. Scoped admin API and browser session, noindex, six legacy finishes and native tea drafts. Second family storefront acceptance open. |
| Commerce ownership | Medusa issued product and variant IDs. Price, region, inventory and reservation checks use native data. Private activation and order snapshot regression across SKU edits open. |
| Editorial ownership and coordination | Legacy English page links compared. Local draft proposals, audit and identity maps in PostgreSQL. Localized Payload workflow and durable provider recovery open. |
| Search and pagination | Name, ID, SKU, barcode, vendor, status, category, stock confidence, missing fields and reference range. Stable ID tiebreaker tested with 500 duplicate names. Collection, brand, schema, orphan, staleness, real search data and saved views open. |
| Columns and bulk | Configurable columns, bulk selection, import, export, mapping and revision-safe batches open. |
| Editor navigation | General, structured content, variants, pricing, inventory, shipping, attributes and SEO implemented for drafts. Schema, links, social, feeds, performance, analytics, history and private preview open. |
| Editor safeguards | Partial. Mobile edit exercised, stale revisions rejected, before-unload protection and field links. Conflict resolution, keyboard and full accessibility audit open. |
| Physical products | Name, handle, topics, intent, summary, brand, vendor, category, collections, tags, type, fixed content sections and typed values. Factual approval and versioned templates open. Other product types excluded. |
| Lifecycle | Native draft create, edit proposals, duplicate with fresh identity and proposal archive. Native revision activation, scheduling, archive sync, rollback and references open. |
| Variants | Native IDs on creation, explicit retirement proposals, SKU, GTIN, MPN, option combinations and schematic override. Existing product expansion, variant dimensions and weight open. |
| Pricing | Native region/list reads, minor unit validation, comparison, free decision, restricted cost and diffs. All 48 disposable native prices differ from private quotes by fixture design. Native promotions and approved parity open. |
| Stock | Location levels, reservations, availability, backorders and observed history. Native race and cancellation replay passed. Staff adjustment workflow and audit open. |
| Media | Private Payload upload, independent rights approval, duplicate detection, assignment, replacement, restore, four WebP/AVIF derivatives and metadata stripping passed on generated rectangles. Visual review and missing image fallback still open. |
| Staff and security | Scoped grants and reader ceiling. API denials and editor race exercised. Full action matrix including approval, archive, export and legacy routes open. |
| Audit | Actor, operation UUID, timestamp, reason, changed fields and before/after proposal recorded. Review exceptions, complete history presentation and rollback open. |
| Operations | Shared draft checks and native creation retry. CSV formula safety, provider interruption, durable reconciliation and one activation per revision open. |
| Acceptance | Root, payment, native payment, mobile edit, migration, connected stack and restore passed at different checkpoints. 1000-row import, same-commit workflows, recovery and consolidated acceptance open. |

## Native SEO

| Requirement | Evidence and remaining work |
|---|---|
| Initial editing | Topic, secondary topics, intent, H1, handle and metadata fallback preview in draft editor. Localization, desktop/mobile SERP and social views open. |
| Shared validation | Versioned issues with severity, reason, owner, field, evidence and remedy. Partial coverage for UI/API. Bulk, import, approval and stored evidence open. |
| Content | Structured inputs and missing fields. Unique copy, hashes, relevance, headings, alt quality, lengths, topic overlap, suggestions and discovery graph open. |
| Navigation | Legacy finish pages preserved. SSR breadcrumbs, related links, pagination, curated facets, depth, cycles and orphan checks open. |
| URLs | Handle syntax only. Transactional reservations, history, one-hop redirects, collisions, canonical checks, locale alternates, query and variant policies open. |
| Indexing | Private noindex retained. Audited intended robots controls, archive responses, observed indexing distinction and sharded sitemap preview open. |
| Metadata | Fallback title and description. Open Graph, image, resolved duplication checks and rendered parity open. |
| Schema and feeds | Existing fixture-only preview retained. Authoritative ProductGroup, Product, Offer, breadcrumb, optional evidence, safe serialization and validated feed open. |
| Integrity blockers | Partial. Identity, markup, supplied GTIN, price precision and permission guards. Approval gate for assets, accessible media, categories, routes, schema and consistency open. |
| Editorial policy | Missing fields flagged. Advisory quality rules and audited exceptions open. No ranking scores or automatic publication. |
| Technical checks | Private connected checks at earlier checkpoint. Rendered inspector, local origin restrictions, status, links, schema, sitemap, SSR, cache recovery, mobile, lab LCP/CLS and JS budget open. |
| SEO workspace | Dedicated issue views, filters, ownership, timestamps, previews, bulk actions and health views open. |
| Integrations | No external submissions. Optional read-only Search Console, CrUX and Merchant Center contracts, comparable period rules and unavailable data handling open. |
| Acceptance | 200 schemas, 1000 facets, collision races, redirection, leakage, approved rendering, bulk, accessibility and recovery open. No hosted or external acceptance. |
