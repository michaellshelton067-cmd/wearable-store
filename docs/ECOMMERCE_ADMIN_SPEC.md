# E-commerce Admin Dashboard — Functional & Technical Specification

**Version:** 1.0 | **Reference:** Shopify Admin | **Date:** 2026-12-15  
**Purpose:** Implementation-ready blueprint for an independent, branded commerce back office.  
**Scope:** Core merchant operations plus optional advanced modules. This is a proposed custom application, not an exhaustive audited clone of Shopify's proprietary admin. Shopify navigation is evolving (including Growth and Messaging); plan, geography and installed apps change availability. Routes, formulas and feature contracts below are proposed for this project. No stack or live-store access was assumed. Example records are synthetic; do not seed real customer PII.

## 1. Architecture of the admin experience

- Desktop: sticky top bar, collapsible left sidebar, scrollable content area, contextual page header, optional right detail rail. Mobile: navigation drawer, responsive cards, horizontally scrollable tables, sticky primary action.
- Top bar: store name/logo and switcher (only if multi-store), global search (Ctrl/Cmd+K), notifications, help, staff profile, optional AI assistant, sign out. Search across permitted orders, customers, products, SKUs, drafts, content and settings; show grouped results and direct links.
- Sidebar: active parent/child highlighting, expandable groups, pinned apps/channels, settings at bottom, permission-gated items, count badges for actionable queues. Retain expansion state per user.
- Page header: breadcrumb/back, title, primary action, secondary actions, overflow menu, optional status and contextual help. Detail pages: main column ~2/3 and supporting rail ~1/3; collapse on small screens.
- Design: neutral canvas, white cards, restrained borders, consistent spacing, compact data tables, status chips with text (never color alone), accessible typography and focus indicators. Use original branding; do not duplicate Shopify trademarks.
- Global record patterns: list → create → detail → edit → archive/delete where legal. Every actionable element must have an actual backend effect; no placeholder metrics or fake successes.

## 2. Master navigation and route manifest

Routes relative to `/admin`. Parent routes are navigable overview/list screens; nested routes can be tabs or pages rather than forced sidebar items. Core = MVP; Advanced = later; Integration = requires external service or additional infrastructure.

```text
/admin                                 Home
├── orders                             Orders [Core]
│   ├── new                            Create order / draft
│   ├── drafts                         Draft orders
│   │   └── :draftId                   Draft detail / invoice
│   ├── abandoned-checkouts            Abandoned checkouts
│   │   └── :checkoutId                Checkout detail
│   ├── returns                        Returns & exchanges [Advanced queue]
│   │   └── :returnId                  Return detail
│   ├── shipments                      Fulfillment / shipping queue [Advanced]
│   └── :orderId                       Order detail / edit / refund / fulfill
├── products                           Products [Core]
│   ├── new                            Add product
│   ├── collections                    Collections
│   │   └── :collectionId              Collection editor
│   ├── inventory                      Inventory
│   │   └── :variantId                 Stock detail / history
│   ├── transfers                      Transfers [Advanced]
│   │   └── :transferId                 Transfer detail
│   ├── purchase-orders                Purchase orders [Advanced]
│   │   └── :poId                      PO detail
│   ├── suppliers                      Suppliers [Custom extension]
│   ├── gift-cards                     Gift cards [Advanced]
│   │   └── :giftCardId                Gift card detail
│   └── :productId                     Product detail
│       └── variants/:variantId        Variant editor
├── customers                          Customers [Core]
│   ├── new                            Add customer
│   ├── segments                       Customer segments
│   │   └── :segmentId                 Segment editor / matching customers
│   ├── companies                      B2B companies [Advanced]
│   │   └── :companyId                 Company / locations / contacts
│   └── :customerId                    Customer profile
│       ├── orders                     All customer orders
│       ├── addresses                  Address book (modal or page)
│       └── store-credit               Credit history [Advanced]
├── marketing                          Marketing / Growth [Advanced]
│   ├── campaigns                      Campaigns
│   │   └── :campaignId                Campaign detail
│   ├── attribution                    Channel performance
│   ├── automations                    Messaging / workflows
│   │   └── :workflowId                Workflow editor / runs
│   └── audiences                      Links to customer segments
├── discounts                          Discounts [Core]
│   ├── new                            Create discount
│   └── :discountId                    Discount editor / usage
├── content                            Content [Core]
│   ├── files                          Media library
│   ├── metaobjects                    Structured content entries
│   │   └── :definitionId/:entryId     Entry editor
│   ├── menus                          Navigation menus
│   └── blog-posts                     Blog posts / blogs
├── markets                            Markets [Advanced]
│   ├── catalogs                       Catalogs / price lists
│   └── :marketId                      Market settings
├── finances                           Finances [Core overview]
│   ├── transactions                   Payment ledger
│   ├── payouts                        Provider settlements [Integration]
│   │   └── :payoutId                  Payout reconciliation
│   ├── disputes                       Chargebacks [Integration]
│   └── statements                     Financial exports
├── analytics                          Analytics [Core overview]
│   ├── reports                        Reports library
│   │   └── :reportId                  Report explorer
│   └── live-view                      Live traffic [Advanced]
├── sales-channels                     Sales channels [Integration]
│   ├── online-store                   Storefront
│   │   ├── themes                     Theme library / deployment
│   │   ├── editor                     Visual editor [Advanced]
│   │   ├── pages                      Static pages / detail editor
│   │   └── preferences                SEO / social / password
│   ├── google                         Google Merchant Center connector
│   ├── meta                           Facebook / Instagram connector
│   ├── pos                            Point of sale (optional)
│   └── :channelId                     Channel configuration / health
├── apps                               Apps / integrations [Integration]
│   ├── installed                      Installed apps
│   ├── webhooks                       Event subscriptions / delivery logs
│   └── :appId                         App configuration / scopes
└── settings                           Settings [Core + Advanced]
    ├── general                        Store details / standards
    ├── organization                   Multi-store (optional)
    ├── plan                           Platform plan (only if SaaS)
    ├── billing                        Platform bills (only if SaaS)
    ├── users                          Staff / invitations
    ├── roles                          Roles / permission matrix
    ├── payments                       Payment providers / capture
    ├── checkout                       Checkout configuration
    ├── customer-accounts              Account authentication / branding
    ├── shipping                       Shipping and delivery
    ├── taxes                          Taxes and duties
    ├── locations                      Warehouses / fulfillment locations
    ├── apps-and-channels              Integration management
    ├── domains                        Domains / DNS / TLS
    ├── customer-events                Pixels / event tracking
    ├── notifications                  Email/SMS templates / logs
    ├── custom-data                    Metafield / metaobject definitions
    ├── languages                      Languages / translations
    ├── privacy                        Consent / data requests
    ├── policies                       Legal policy documents
    └── audit-log                      Store activity / security history
```

Route matching must prioritize static paths (`new`, `drafts`, `segments`) over dynamic IDs. Use opaque database IDs in URLs; display human-readable order numbers separately.

## 3. Shared list, form, detail and workflow contracts

Apply to all relevant entities, including child modules.

| Pattern | Required behavior |
|---|---|
| List | Title, count, create/import/export (when supported), search, saved views, filter chips, sort, table/grid selection, column controls, pagination, empty/error/loading states |
| Selection | Individual checkboxes; header checkbox selects page only; indeterminate state; explicitly offer selection of all filtered results; show selected count; bulk action preview and outcome |
| Filtering | Server-side filters/sort/search; URL encodes view; reset; saved views with owner/shared scope; stable tie-break by ID; cursor or consistent pagination |
| Bulk edit | Spreadsheet-like editable fields, validation by row, changed cell marker, save/discard, partial failure report; permission and concurrency checks |
| Import | Template CSV, upload, mapping, preview, duplicate policy, validate, confirm, asynchronous job, row-level errors, results and audit record |
| Export | Current page / selected / filtered / all (as permitted); columns and file format; async job for large sets; short-lived authenticated download; escape spreadsheet formulas |
| Forms | Required fields, inline errors, accessible labels, server validation, save/cancel, dirty state guard, duplicate checks, optimistic concurrency version |
| Details | Record title and status, relevant KPIs, linked records, action menu, timeline, contextual blocks, metadata/tags where relevant |
| Destructive actions | Explain impact, confirm, permission check, audit, soft delete/archive when appropriate; never erase required accounting records |
| Background jobs | Pending/running/succeeded/partial/failed; progress, retry only failed items safely, notification, job result; do not fabricate completion |
| Timeline | Reverse chronology grouped by date; actor (staff/system/provider/customer), event, local timestamp, links, internal comment with attachments; system events immutable |
| Notifications | Success/error feedback only after server confirms; asynchronous status; notification center deep links and unread states |

## 4. Home dashboard

**Route:** `/admin` — current date range, store/channel selector, compare previous period. KPI cards: gross sales, net sales, total sales, orders, average order value (AOV), sessions, conversion rate, returning customer rate, units sold. Click card to corresponding report. Revenue and orders charts; recent orders (number, customer, payment, fulfillment, total); tasks (unfulfilled, payment pending, returns, low stock, disputes); bestsellers; channel revenue; inventory alerts. Setup checklist (payments, shipping, taxes, domain, products, test checkout) with actual completion conditions. Optional customizable widget order, pin/hide, targets. No data: setup checklist and zero/unknown indicators distinguished.

## 5. Orders

### 5.1 Orders list `/orders`

Header: Export, Create order; optional print. Views: All, Open, Unfulfilled, Unpaid, On hold, Archived, Canceled; saved views. Columns: selection, order #, created date/time, customer, channel, total/currency, payment status, fulfillment status, item quantity, delivery status, shipping method, tags, risk (permission gated). Search order #, customer/email, SKU, tracking. Filters: dates, status axes, location, channel, tags, destination, amount, payment method, risk, delivery method. Actions: capture authorized payments, mark externally paid with evidence, fulfill selected eligible lines, print packing slips, archive/unarchive, add/remove tags, export; no indiscriminate refunds or cancels.

### 5.2 Order detail `/orders/:orderId`

- Header: order #, date, sales channel, status badges; Edit, Refund, Return, More actions (duplicate, invoice, print, archive, cancel, view customer-facing order status).
- Fulfillment card(s) per location and shipment: product thumbnail/title/variant/SKU, ordered and fulfilled quantities, destination, package, shipping method; fulfill full/partial; hold/release; change assigned location if eligible; tracking carrier/number/URL; create or buy label through integration; notify customer; packing slip; cancel fulfillment where possible; delivery events.
- Payment card: line subtotal, discounts, shipping, tax/duties, total, captured, refunded, outstanding; provider and transaction reference, payment method masked; authorization expiration; capture, manual payment, invoice/reminder, refund full/partial with reason, gateway status. Never mark captured on unconfirmed gateway request.
- Customer rail: clickable customer, order count, email/phone, shipping and billing snapshots, edit authorized address, contact, notes, tags, metafields, risk signals; do not replace historical addresses when customer changes address later.
- Timeline: creation, invoice/confirmation, edits, payment events, fulfillment, label/tracking, returns/refunds, cancellation, internal notes with files; distinguish queued email from sent/delivered.
- Editing: add/remove/change unfulfilled items, discounts, shipping price, recalculated taxes; show balance/refund difference, reserve/release stock atomically, create adjustment history and notify as selected. Preserve original item price/title snapshot.

### 5.3 Status axes (independent)

| Axis | Proposed values |
|---|---|
| Order lifecycle | Open, canceled, archived (archive is visibility, not payment) |
| Payment | Pending, authorized, partially paid, paid, partially refunded, refunded, voided, failed/expired |
| Fulfillment | Unfulfilled, on hold, scheduled, partially fulfilled, fulfilled |
| Shipment | Label created, in transit, out for delivery, delivered, exception, returned |
| Return | Requested, approved, declined, in progress, received, completed, canceled |

A fulfilled order can be payment pending (e.g. manual payment). Never infer payment from shipment status. Use explicit state transition guards and provider events; retain historical states in events.

### 5.4 Draft orders `/orders/drafts`

List: draft #, date, customer, total, invoice status, updated time, tags; search/filter by status/customer. Create/edit: customer picker or create customer, variant search, custom line item, quantity, line/order discounts, shipping, tax exemption, currency, optional reserve inventory with expiry, notes/tags/metafields, payment terms. Save draft, send secure invoice link, copy checkout link, complete via verified payment or pending manual payment, duplicate, delete eligible draft. On conversion: link original draft, allocate unique order #, create inventory reservation once, write timelines and optionally send confirmation; retry must not create second order.

### 5.5 Abandoned checkouts `/orders/abandoned-checkouts`

Columns: checkout ID, customer/contact if known, date, cart total, items, recovery status, email status. Detail: cart snapshot, customer, attempted payments with sanitized errors, checkout events, recovery eligibility and link. Actions: send recovery email where permitted, copy valid recovery URL, create draft, view recovered order. Expiration, consent and suppressed addresses enforced; never retain raw card data.

### 5.6 Returns and exchanges `/orders/returns`

List: RMA, order, customer, request date, status, requested quantity, expected refund, tracking, assignee. Detail: eligible line items, quantities, reason, photos, approval, return label/instructions, inspection, restock/dispose, exchange variants and price differences, refund preview, status timeline. Rules: return window, final-sale exceptions, shipping/fees, partial returns; cumulative returned quantities ≤ purchased/eligible quantities; refund ≤ refundable amount; return does not imply refund and refund does not imply restock. Optional customer self-service request portal.

### 5.7 Shipments `/orders/shipments`

Queue by location, carrier, due date, hold and status. Select eligible orders, batch labels/packing slips, track shipment, flag exceptions, reroute only via carrier-supported actions. Store actual label cost; link shipment to fulfillment and order; sync carrier events idempotently.

## 6. Products and inventory

### 6.1 Product list `/products`

Header: Import, Export, Add product. Views: All, Active, Draft, Archived; optional Unlisted. Columns: image, title, status, inventory summary, category, vendor, type, channels, variants, price range. Search title/SKU/barcode/vendor. Filters: collection, tag, status, stock, price, publication, vendor, category. Bulk actions: edit prices, publish/unpublish channels, tags, collection membership, archive/activate, export, delete eligible records. Archive products referenced by historical orders.

### 6.2 Product create/detail `/products/:productId`

- Main cards: title, rich-text description, media gallery (upload, reorder, alt text, image/video/3D where supported), taxonomy category and attributes, price, compare-at price, cost, margin preview, taxable flag, physical/digital flag, shipping weight and dimensions, customs country/HS code.
- Inventory: tracking enabled, continue-selling-when-out-of-stock policy, SKU/barcode, per-location quantities and availability; links to inventory history.
- Variants: option names (e.g. size/color), values, generate combinations, table thumbnail/variant/SKU/price/quantity; add/edit/delete eligible variant; variant-specific media, price/cost, weight, inventory and publication. Unique option combinations per product, stable variant IDs; preserve order snapshots.
- SEO: search preview, page title, meta description, URL handle, redirect on handle change, canonical rules. Custom fields: typed metafields, related products, variant data.
- Rail: status, sales channels and publishing schedule, vendor/type, collections, tags, template. Actions: save, preview, duplicate, archive, publish/unpublish, bulk edit, view on storefront, activity timeline. Storefront reads published catalog only.

### 6.3 Collections `/products/collections`

List: cover image, title, type, product count, publication, conditions summary. Create/edit: title, description, cover, manual product selection/reordering or dynamic conditions (match all/any, tag/vendor/price/category/stock), exclusions, default sort, channels, SEO, template. Preview membership, re-evaluate after product changes. Bulk publish/archive/delete. Collection removal does not delete products.

### 6.4 Inventory `/products/inventory`

Location selector; table: product/variant, SKU, unavailable, committed, available, on hand, incoming. Search/filter by SKU, location, stock state. Edit by delta or absolute count with reason; bulk edit; CSV import/export; history with old/new, delta, actor, reason, order/transfer references. Proposed invariant: on_hand = available + committed + unavailable; incoming separate; enforce no negative available unless explicit backorder policy. Checkout reservation and fulfillment use transactional locks; fulfillment decrements on-hand and committed, cancellation releases commitment. Low-stock thresholds and alerts by location. Inventory ledger is source of truth; periodic reconciliation.

### 6.5 Transfers `/products/transfers`

List: transfer #, origin/destination, status, items, ETA, received count. Detail/create: source and destination, variants, requested quantities, shipments, tracking, dates, notes/tags, timeline. Draft → ready → in transit → partially received → received; cancel only eligible quantities. Reserve source inventory, deduct shipped, increment destination incoming, receive accepted quantities, record damage/rejection; prevent double receipt. Support multiple shipments per transfer and cost adjustments if needed.

### 6.6 Purchase orders `/products/purchase-orders`

List: PO #, supplier, destination, status, expected arrival, total, received quantities. Create: supplier, products, quantity, unit cost, currency, payment terms, discounts, freight/tax, ETA, notes and reference. Draft → ordered → partially received → received/closed/canceled. Export PO PDF/CSV; send to supplier with logged email; link one or more transfers/receipts; partial receiving, landed cost allocation; record shortages and damages. A PO is not a customer order.

### 6.7 Suppliers `/products/suppliers` (custom)

List/detail: legal name, contact, locations, lead time, terms, currency, linked variants, supplier SKUs/cost, PO history, fulfillment capabilities, notes, attachments. Create/edit/archive; import/export; flag inactive supplier. Optional supplier product feed sync, mapping and error queue.

### 6.8 Gift cards `/products/gift-cards`

List: masked code, status, customer/recipient, initial value, balance, currency, created/expiry. Create gift card product with denominations or issue card manually; send securely, resend if authorized, deactivate, view redemption ledger, export masked data. Never expose full code after secure delivery except controlled issuance; hash or otherwise securely protect redeemable credentials. Atomic redemption and reversal; enforce nonnegative balance; expiry rules configured per applicable law.

## 7. Customers — detailed CRM specification (priority)

### 7.1 Customers list `/customers`

Header: Customers | Import | Export | Add customer. Saved views: All customers, Email subscribers, First-time, Returning, VIP, No orders, Abandoned checkout, custom segments. Table layout example (synthetic data, amounts match sample structure):

| Select | Customer name | Note | Email subscription | Location | Orders | Amount spent |
|---|---|---|---|---|---:|---:|
| [ ] | John Kennedy | — | Subscribed | Saint Louis, MO, US | 1 | $172.50 |
| [ ] | John Kennedy | — | Not subscribed | Saint Louis, MO, US | 0 | $0.00 |
| [ ] | Alex Morgan | — | Not subscribed | Rockaway, NJ, US | 2 | $57.50 |
| [ ] | Michael Smith | — | Subscribed | Clifton, NJ, US | 4 | $717.50 |
| [ ] | Jack Smith | — | Subscribed | Smithfield, VA, US | 1 | $0.00 |

- Name links to `/customers/:customerId`; selection independent of link. Same names can coexist; never use name as primary key. Show note icon or truncated preview; tooltip only to authorized staff. Default address gives location; no address = em dash.
- Search full/partial name, email, phone, postal address. Filter email/SMS consent, country/region/city, tags, order count, spend, created date, last order date, RFM group, company, account status. Sort newest/oldest, name, amount, orders, last order. Optional columns: email, phone, tags, last order, created date, account status, currency, assigned staff. Persist view per staff. Pagination with count and keyboard navigation.
- Selection: header selects five visible records in sample; offer select all matching records explicitly; clear selection after successful operation or keep failed rows. Bulk actions: add/remove tags, add to workflow/segment by rule/tag, export, edit permitted fields, archive/delete eligible profiles, send campaigns only to eligible recipients. Merge restricted to two selected profiles with conflict preview.

### 7.2 Add customer `/customers/new`

Fields: first/last name; email; phone (international normalization); preferred language; email and SMS subscription consent (separate controls, default not subscribed unless evidence); account state; address (recipient, company, address lines, city, country, region, postal code, phone, default flag); tax status/exemptions; internal note; tags; typed metafields. Required identity: at least name or contact identifier per store policy; contact validation; allow offline profile without email. Check duplicate normalized email/phone within store, offer existing profile or explicit resolution; names not deduped. Save creates customer, emits `customer.created`, logs actor/source, refreshes customer list. Cancel leaves no record. Customer profile is not a staff user and does not automatically grant authentication.

### 7.3 Customer profile `/customers/:customerId`

**Header:** John Kennedy | More actions (create order, merge, request personal data, erase personal data, delete if eligible) | contextual Save if editing.

**Summary metrics row:** Amount spent $172.50 · Orders 1 · Customer since 3 months · RFM group Active. The amount is illustrative, not verified paid revenue. For this custom app define separate metrics: ordered value = non-canceled order totals less applicable returns/adjustments; amount spent = captured/verified manual payments less completed refunds (reporting currency, documented treatment of tax/shipping/store credit). In this example, if the sole order is genuinely unpaid, paid spend is $0 and ordered value is $172.50. If Shopify-equivalent label is desired instead, explicitly label/order-value semantics and retain paid spend separately. Orders count includes placed non-canceled orders, not drafts; customer since uses created_at; RFM based on qualifying paid order data, not manually editable (sample group illustrative).

**Main column:**

1. Last order placed — #1008 (click → order detail), Payment pending, Fulfilled, $172.50 order total, September 28, 2026 11:07 AM, source Quick Sale; thumbnail and product title: Clinique Dramatically Different Moisturizing Lotion+ for Face; quantity 6 × $28.75, line total $172.50. View all orders; Create order preselects customer. If no orders, show empty state and Create order CTA.
2. Order history — order #, date, payment/fulfillment, channel, total, refund; filter/paginate; open full order. Optional display of abandoned carts and returns as linked records.
3. Blocks — typed custom fields, optional extension blocks (loyalty, subscriptions, support tickets) with allowed app scopes; empty state/add block permission. No untrusted HTML or arbitrary client scripts.
4. Timeline — comment composer with staff avatar, text, file attachment picker, submit button; show “Only authorized staff can see comments.” Reverse chronological date groups, timestamp and actor. Example: Sep 28, 11:07 AM: Order confirmation sent to customer (masked recipient); 11:07 AM: Staff created order #1008 from draft #D4; 11:07 AM: Customer created by Draft Orders. Actual timeline sourced from immutable events, not hardcoded. If email failed, record failure instead of sent. Comments store author and visibility; edit/delete policy separate from system events; files private and scanned.

**Right column:**

| Card | Fields and operations |
|---|---|
| Customer | Name, internal customer ID, contact email/phone, language, account state; edit contact; send transactional email via approved template; copy permitted fields |
| Default address | Full postal address, shipping phone; edit; manage other addresses; select default; validate formats by country |
| Marketing | Email status (subscribed/not subscribed/unsubscribed/pending), SMS status separately; consent source and recorded time; edit with evidence; suppression overrides |
| Tax | Collect tax or explicit exemptions and reason; permission controlled |
| Store credit | Balance by currency, issue/debit with reason, transaction list; privileged action; append-only ledger |
| Notes | Internal free-text note, save, updated by/time; not shown on storefront |
| Tags | Existing chips, suggestions, add/remove; used for segments |
| Metafields | Validated custom field types, e.g. preferred size, customer tier; save |
| Company (optional) | B2B company and location, contact permissions, payment terms; link to company |

### 7.4 Customer data and activity rules

- Create automatically from successful account signup, qualifying checkout/order, subscribed lead, manual admin, draft or import; idempotently associate existing customer by verified identifiers, avoid unsafe guest-account linking. Preserve historical guest order identity snapshots.
- Maintain consent event log per channel: status, source, timestamp, proof reference, actor; account/login status independent of marketing consent. Unsubscribe takes effect immediately; marketing sends check consent again at send time. Transactional mail separate.
- RFM: recency = days since last qualifying paid order; frequency = qualifying order count within defined lookback; monetary = net paid amount in reporting currency. Configurable buckets or quantiles, versioned group mapping (e.g. Active, Loyal, Champions, At risk, Dormant, New, No orders); refresh after qualifying events plus scheduled job; show last computed at, explain rules. Do not claim identical Shopify RFM thresholds.
- Merge: select source and target; preview contacts, addresses, tags, consent conflicts, orders, credit, company membership and auth identity; reject if unresolved identity/credit/account conflicts; preserve most restrictive marketing preference unless fresh evidence; reassign permitted references in transaction, maintain alias mapping, audit source/target; no loss of orders. Never merge by name alone.
- Privacy: request data export, verify identity through approved workflow, scoped export and secure delivery; erase/anonymize permitted PII while retaining required transaction records and minimal suppression evidence; propagate to integrations; log request/result, not erased values. Delete only eligible profiles; permission and retention policy enforced.

### 7.5 Import/export

Customer CSV recommended columns: external_id, first_name, last_name, email, phone, email_consent, sms_consent, consent_source, consent_at, company, address1, address2, city, province, country, postal_code, address_phone, tags, note, tax_exempt, language, metafield.*. UTF-8. Download template; upload → mapping → validation → preview (new/update/skip/error) → duplicate policy → confirm → job report. Existing contacts updated only on explicit chosen keys; never infer opt-in or overwrite consent blindly. Imported rows cannot directly set aggregate orders/spend/RFM; import historical orders via separate controlled migration if needed. Export selected/page/filtered/all with column selection, customer permission check, audit, expiring link. Large jobs chunked and retry-safe.

### 7.6 Segments `/customers/segments`

List: name, description/query, matching count, updated at/by, last used. Create from template or query builder; AND/OR groups with fields/operators, e.g. `order_count >= 2 AND email_consent = 'subscribed'`; preview matches; save dynamic rule, duplicate, rename, delete, export eligible customers, use for discount/campaign. Re-evaluate on relevant data changes, show count freshness. Validate typed filter AST server-side; never execute arbitrary SQL. Membership dynamically computed, or cached with invalidation. Static audiences via tags or explicit lists only where supported.

### 7.7 Companies (B2B) `/customers/companies`

List: company, locations, contacts, order count/spend, status. Detail: legal name, tax info, external ID, contacts and roles, locations with shipping/billing, catalogs, payment terms, tax exemptions, assigned staff, orders, notes and activity. Create/edit, assign/remove customer, location-specific access, approve contacts, draft order on behalf of company, archive. Customer may belong to multiple permitted locations; enforce on storefront/API. Advanced: approval workflows, deposits, volume pricing.

## 8. Marketing / Growth

- Overview: attributed sales, sessions, conversion, campaign spend, ROAS, channel performance, active automations. Date range, channel filter, attribution model and freshness. Do not equate attributed revenue with incremental revenue.
- Campaigns list: name, status (draft/scheduled/active/paused/completed/failed), channel, audience, start/end, spend, sessions, orders, revenue. Create/edit: objective, channel, audience segment, content/creative, UTM source/medium/campaign, schedule, budget if provider supports it. Preview/test, launch/pause through provider, duplicate, archive, report. Track provider IDs and sync failures.
- Attribution: first/last touch or documented supported model; UTM/referrer, paid/organic, campaign, orders, conversion, cost, ROAS. Link to reports. Show unknown traffic and unattributed orders rather than guessing.
- Automations: list name, trigger, status, last run, recipients, conversions, errors; editor trigger → conditions → delay → action (send email/SMS, tag, internal notification). Templates: welcome, abandoned checkout, order follow-up, win-back, VIP. Version workflows, test against sample event, activate/pause, inspect runs and retries. Idempotency, rate limits, suppression, unsubscribe checks at dispatch. Actual delivery depends on connected provider.
- Messaging: templates, audience preview, email/SMS sender verification, test send, schedule, sending queue, delivery/bounce/unsubscribe report. Separate transactional and promotional communications.

## 9. Discounts

List: name/code, method (code/automatic), type, status (scheduled/active/expired/disabled), usage, start/end, sales impact. Search and filter; export, duplicate, activate/deactivate, delete unused rules. Create/edit types: amount off products, amount off order, buy X get Y, free shipping. Define fixed/percentage, eligible products/collections/variants, minimum quantity/spend, customers/segments/markets, usage limits global/per customer, combination rules, active dates/time zone, channel, maximum shipping cost if applicable. Preview scenarios. Checkout calculates eligibility and allocation server-side, including tax treatment, currency rounding, priority/conflicts. Redeem atomically at order commit; define release on cancellation. Historical orders retain discounts even after rule changes. Prevent abuse via limits and rate limiting.

## 10. Content management

| Page | List / columns | Editor and actions |
|---|---|---|
| Content overview | Recently edited assets, definitions, menus, posts | Quick create; search content |
| Files | Thumbnail, name, type, size, alt, used in, uploaded/updated | Upload images/videos/documents; search/filter; grid/list; edit filename/alt; replace with reference preview; copy permitted URL; delete only with reference check; CDN processing |
| Metaobjects | Definition, entry name, handle, status, updated | Create definitions with typed fields, validations, references, required/localized fields; create entries, draft/publish, bulk edit, preview, archive; expose to storefront only when allowed |
| Menus | Name, handle, items, updated | Add labels and links to products/collections/pages/posts/policies/custom URLs, drag/drop nesting, reorder, preview, save; detect cycles/broken internal links |
| Blog posts | Title, author, blog, visibility, publish date, tags | Rich content, excerpt, image/alt, author, blog, tags, comments moderation, SEO, scheduled publishing, preview; edit/create/archive/delete |

Media: private attachments separate from public catalog assets. Validate file types by bytes, scan malware, size limits, generate thumbnails, optimize images, sanitize rich text, deny unsafe uploads. Use signed URLs for restricted files and CDN for published media.

## 11. Markets and catalogs

- Markets list: name, type, regions/channel/company audience, currency, active status, catalog count. Create/edit geographic, retail, B2B or channel market; active/inactive, parent inheritance, included regions or conditions, currency and exchange-rate source, rounding, languages, domain/subfolder, price adjustments, shipping/tax/duties, product availability, theme/checkout settings when implemented. Preview market-specific experience; resolve overlapping rules deterministically. Deactivation does not alter historical orders.
- Catalogs: list name, assigned markets/companies, products, price adjustment, status; create/edit included/excluded products, variant fixed price, percent adjustments, compare-at, currency, quantity min/max/increment, volume breaks, assignment. Preview effective price and precedence; enforce on server, not just storefront display.
- Never promise multi-currency checkout until payment gateway and settlement support are verified. Preserve original currency plus FX snapshot for reporting.

## 12. Finances

- Overview: gross/ net sales, collected payments, refunds, discounts, tax/duties, shipping charged, provider fees, payout balance, pending/available funds, latest transactions and payouts. Date/currency filters. Distinguish sales, cash, liabilities and settlements.
- Transactions table: ID, order #, customer (restricted), provider, kind (authorization/capture/refund/void/fee/adjustment), status, currency, gross, fee, net, processed date. Detail: provider reference, reconciliation, event history, related refund/order, sanitized failure reason. Search/export and filter; no manual edit of provider-confirmed transactions.
- Payouts: date, provider payout ID, destination masked, currency, amount, status; detail lists included transactions, adjustments, fees, reserves, reconciliation totals, unmatched events. Sync provider API and webhook; no pretend payouts. Actual payout scheduling/control only if supported.
- Disputes: case ID, order, provider, reason, amount, evidence deadline, status, outcome; detail evidence checklist, upload, submit to supported provider with explicit action, log deadline and result. Keep sensitive docs restricted.
- Statements: sales, tax, payment, refund and settlement reports; date/currency filters, CSV exports, accountant access; reconciliation report flags missing/duplicate transactions. Optional accounting integration.
- Financial invariants: use integer minor currency units or precise decimals; never floating-point money. Keep transaction currency and reporting FX rate/date. Net revenue definition documented separately from funds collected and available. Refunds, credit and gift-card liabilities separate ledger entries; never silently change ledger history.

## 13. Analytics

- Overview: customizable cards, date range and comparison, store/channel/market filter, metric drilldown; show sales, orders, AOV, conversion funnel, traffic, customers, top products, sales over time and by channel, fulfillment performance, inventory alerts. Display last refreshed and data gaps.
- Reports library columns: report name, category, last viewed, author, saved status. Categories: sales (product/variant/vendor/channel/time/discount); acquisition (source, referrer, UTM, location); behavior (landing pages, device, sessions, search, funnel); customers (new vs returning, cohorts, RFM, repeat purchase); inventory (stock, sell-through, days remaining); finance (tax, transactions, refunds, fees, payouts); marketing (campaign/channel attribution); fulfillment (time to fulfill, delivery, returns); profit (cost of goods, gross profit/margin where costs known).
- Report explorer: metric/dimension selector, date, grouping, filters, sort, chart/table, comparison, annotations, save/duplicate, export; click row to scoped entity list. Use controlled query builder, not arbitrary SQL from UI. Enforce row-level and sensitive-field access. Time series and report totals must reconcile with documented definitions.
- Live view: active sessions, cart additions, checkouts, purchases, approximate geographic distribution; streaming or polling, freshness and bot exclusion. No precise customer location exposure. Respect consent and telemetry settings.
- Metric contract: Gross product sales = pre-discount item sales; net product sales = gross product sales − discounts − product returns (define recognition dates); total sales = net product sales + net shipping + taxes/duties and applicable fees; AOV = net eligible order value / eligible orders (explicit tax/shipping choice); conversion = purchasing sessions / eligible sessions; returning customer rate = returning purchasers / all purchasers in period; gross margin = (net product sales − recognized COGS)/net product sales. Zero denominators show N/A. These are proposed definitions, not claims of exact Shopify formula parity.

## 14. Sales channels / Online Store

- Channel dashboard: channel, connection status, published products, sync errors, orders, revenue, last sync, settings. Connect via authorized credentials, validate scopes, publish/unpublish selected products, inspect error details, retry, disconnect with impact warning. Shared products/orders/customers remain single source of truth.
- Themes: active theme and theme library; preview, duplicate, upload/import if supported, publish with confirmation, version history/rollback, theme settings (logo, palette, typography, spacing, layout); code editing only with sandbox and authorization. For a headless storefront replace theme deployment with template/config/version management, not a fictional theme engine.
- Visual editor: route/template selector (home, product, collection, cart, page, blog, account), section/block tree, add/remove/reorder, content settings, responsive preview, draft/publish, version rollback, device widths. Store typed JSON layout; validate rendering and avoid arbitrary executable user content. Requires storefront rendering contract.
- Pages: title, handle, status, last edit, template; create/edit rich content or blocks, SEO metadata, publish schedule, preview, redirect on slug changes. Menus link to Content > Menus; blogs to Content > Blog posts.
- Preferences: homepage title/description, social share image, canonical base, robots/sitemap controls, storefront password or preview access, tracking integration links. Never expose private preview tokens.
- Google Merchant Center connector: account authorization; product feed mapping (id/title/description/link/image/price/availability/brand/GTIN or MPN/condition/shipping), variant item group, country/language, feed sync status, item diagnostics, issue remediation, incremental updates. Use actual API/feed capability; no approval or traffic guarantees. Meta connector similarly handles catalog mapping/eligibility and provider-specific errors. POS optional: location, register, staff permission, payment provider, receipts, offline reconciliation.

## 15. Apps and integrations

List: app name, purpose, enabled, scope, installed by/date, last sync, errors. Detail: configuration, permissions, credentials masked, connectivity test, run history, retry, disable/uninstall. Connectors for payment, shipping, email/SMS, tax, accounting, search, ads and supplier feeds. Secrets encrypted server-side; never send to browser or logs. Least-privilege scopes, separate test/live environments, credential rotation and revocation. Webhooks page: topic, destination, status, signing secret management, attempt status, retries, payload redaction; subscribe/unsubscribe, replay permitted delivery. Verify signatures and timestamps on inbound events. Outbox and deduplication for outbound/inbound; dead-letter queue. Extension blocks declare placement and scoped data access; no unrestricted plugin scripts. Optional workflow engine or AI assistant uses same RBAC and explicit confirmation for risky actions.

## 16. Settings — page-level requirements

| Route / page | Configuration, controls and workflow |
|---|---|
| General | Store name/logo, legal business and contact details, addresses, base currency, time zone, units, order prefix/suffix, default locale; validate and audit changes. Currency change with historical data requires migration strategy. |
| Organization | Optional multi-store list, organization name, store membership, scoped access, switcher; strict tenant isolation. |
| Plan | SaaS-only feature limits, plan, upgrade/downgrade, cancellation, effective date; hide if single-owner system. |
| Billing | SaaS-only billing profile, masked payment method, invoices, charges, credits, download invoices; separate from merchant customer payments. |
| Users | Staff name/email, role, status, last active, MFA state; invite, resend/revoke invite, suspend, remove; cannot remove last owner. |
| Roles | Role list, permission matrix (read/create/update/delete/export/manage per domain plus sensitive actions); create/duplicate/edit role, assign; enforce on API and UI. |
| Payments | Provider connections, modes, accepted methods, manual methods, automatic/manual capture, test checkout, webhook health; no raw card numbers or CVV; restricted changes and audit. |
| Checkout | Contact fields, required address fields, phone rules, guest/account options, marketing opt-in, shipping/payment method ordering, checkout branding, checkout language, order processing, fraud/risk options; preview and test. |
| Customer accounts | Enable accounts/sign-in links, auth method, session security, account branding, account menu, order history, addresses, store credit visibility, self-service returns; never auto-link unverified guest accounts. |
| Shipping and delivery | Shipping profiles/product groups, zones/countries, flat/price/weight/carrier rates, free shipping thresholds, packages dimensions/weight, processing time, pickup/local delivery, fulfillment locations, carrier accounts, return rules; rate preview and validation. |
| Taxes and duties | Registrations, jurisdictions, inclusive/exclusive pricing, product tax categories/overrides, customer exemptions, duties and customs, tax provider, test calculations. Use qualified tax guidance for launch jurisdictions. |
| Locations | Location name, address, active, fulfills online orders, priority, inventory, pickup, hours; add/edit/deactivate; transfer stock or resolve orders first. |
| Apps and sales channels | Install/connect, scopes, provider accounts, configuration, sync health, disconnect; links to app/channel detail pages. |
| Domains | Add domain, DNS verification instructions, TLS status, primary domain, redirects/subdomains, renewal info where provider supports; ownership verification before activation. |
| Customer events | Pixel/provider list, event schema, consent categories, test mode, enable/disable, debug event stream; redact PII and comply with consent. |
| Notifications | Sender identity, customer/staff template list (order confirmation, invoice, refund, shipment, delivery, account login, return, recovery), localized subject/body, variables, preview/test, version history, delivery logs and retry. |
| Custom data | Definitions by owner type (product, variant, customer, order, collection etc.), namespace/key, data type, validation, access and translations; add/edit definitions, migrate/delete with impact preview. |
| Languages | Default and enabled languages, translation completeness, edit strings/content per locale, publish/unpublish, fallback rules, localized URL/SEO and notification preview. |
| Privacy | Consent banner, purpose categories, marketing preferences, opt-out, retention rules, verified access/erasure requests, data processor integrations, policy links, audit. Config needs jurisdiction-specific review. |
| Policies | Refund/return, shipping, privacy, terms, cancellation, contact info, optional legal notice; versioned content, preview/publish, storefront/checkout display and effective date. |
| Audit log | Timestamp, actor, action, entity, source, outcome, correlation ID, sanitized change summary; filter/export with privileged access; tamper-resistant retention. |

## 17. Data model and relationships

Suggested relational entities (names illustrative). Each mutable record has UUID/opaque ID, store_id, created_at, updated_at, version; tenant scope where applicable. Use foreign keys, unique constraints, indexes and explicit retention policies.

| Domain | Entities and relations |
|---|---|
| Identity | stores → staff_users / staff_memberships → roles → role_permissions; sessions, invitations, MFA, audit_logs |
| CRM | customers → customer_addresses, consent_events, customer_notes, customer_tags, credit_accounts → credit_entries; segments → segment_rules; companies → company_locations / company_contacts |
| Catalog | products → product_options → option_values; products → variants → variant_option_values; product_media, collections → collection_memberships / rules; tags; channel_publications |
| Inventory | locations; variants × locations → inventory_levels; inventory_movements; reservations; transfers → transfer_lines → transfer_shipments / receipts; suppliers → purchase_orders → purchase_order_lines |
| Checkout | carts → cart_items; checkouts → checkout_attempts; draft_orders → draft_lines; invoices / secure payment links |
| Orders | customers → orders → order_lines, order_adjustments, order_address_snapshots; orders → fulfillments → fulfillment_lines → shipments/tracking_events; orders → returns → return_lines; exchanges |
| Payment | orders → payment_intents → payment_transactions; refunds → refund_lines; payouts → payout_transactions; disputes → dispute_evidence; gift_cards → gift_card_entries |
| Promotion | discounts → eligibility_rules / usage_records; campaigns → campaign_events; workflows → workflow_versions / workflow_runs / steps; message_deliveries |
| Content | media_assets, pages, blogs → posts, menus → menu_items, metafield_definitions → metafield_values, metaobject_definitions → entries; translations; theme_versions |
| Markets | markets → market_conditions / market_catalogs; catalogs → catalog_prices; exchange_rate_snapshots; domains |
| Infrastructure | integrations, encrypted_credentials, webhook_subscriptions, webhook_events, outbox_events, jobs, notifications, timeline_events, attachments, saved_views, report_definitions, analytics_events, privacy_requests |

Customer/orders linkage: order.customer_id may be null for historical guest order where identification is unavailable; snapshot name/contact restricted. Order lines retain purchased variant ID if available plus immutable title, price, SKU, tax, currency. Product edits must not rewrite paid order history. Financial and inventory ledgers append-only. Public storefront queries only published resources. Do not store card data.

## 18. API contracts and system events

Stack-neutral REST-style examples (GraphQL or existing commerce engine equivalent acceptable). API prefix `/api/admin/v1`. Authenticate and authorize every request; derive store scope from trusted session, not arbitrary client store_id.

```text
GET    /customers?query=&segment=&sort=&cursor=&limit=
POST   /customers
GET    /customers/:id
PATCH  /customers/:id                     (If-Match/version)
GET    /customers/:id/orders
GET    /customers/:id/timeline
POST   /customers/:id/comments
POST   /customers/:id/addresses
PATCH  /customers/:id/addresses/:addressId
POST   /customers/:id/consent-events
POST   /customers/:id/credit-adjustments
POST   /customers/merge                   (preview + confirm)
POST   /customers/import-jobs
POST   /customers/export-jobs
POST   /segments                          (validated rule AST)
POST   /segments/preview
GET    /segments/:id/customers
GET    /products /inventory /orders       (same list contract)
POST   /products
PATCH  /products/:id
POST   /inventory/adjustments
POST   /draft-orders
POST   /draft-orders/:id/send-invoice
POST   /draft-orders/:id/complete
POST   /orders/:id/fulfillments
POST   /orders/:id/capture
POST   /orders/:id/refunds
POST   /orders/:id/cancel
POST   /orders/:id/returns
POST   /discounts/preview
GET    /reports/:id?from=&to=&groupBy=
GET    /jobs/:id
GET    /jobs/:id/result
POST   /webhooks/providers/:provider      (signature verification)
```

List response `{ data: [...], pageInfo: { nextCursor, hasNextPage }, totalCount: number|null }`; report counts may be estimated only if labelled. Errors `{ code, message, fieldErrors, requestId }`; 401 unauthenticated, 403 forbidden, 404 out of scope, 409 conflict, 422 invalid, 429 limited. Mutation response authoritative new state; require idempotency keys for financial/order/stock actions and event processing. Never rely on client-calculated totals. Use conditional updates for forms, transactions/locks for ledgers and stock. For bulk operations snapshot IDs or clearly define query execution semantics; do not act on unintended later matches.

Domain events (versioned payloads with id, store, actor, occurred_at, correlation_id, entity_id): `customer.created`, `customer.updated`, `customer.consent_changed`, `customer.merged`, `draft.created`, `draft.converted`, `order.created`, `order.edited`, `order.canceled`, `payment.authorized`, `payment.captured`, `payment.failed`, `refund.completed`, `inventory.adjusted`, `fulfillment.created`, `shipment.updated`, `return.requested`, `return.received`, `product.published`, `discount.redeemed`, `message.sent`, `message.failed`, `privacy.requested`, `privacy.completed`. Use transactional outbox to avoid losing events between DB commit and queue. Timelines and analytics projections consume events idempotently; timeline shows actor, timestamp, description and resource link. Protect PII in payloads.

## 19. Roles, security and operations

| Role | Default scope |
|---|---|
| Owner | All store settings, staff, finance, commerce; protected owner transfer |
| Administrator | Operational management; owner-only settings restricted |
| Order operations | Orders, draft, fulfillment/returns; refunds separately granted |
| Customer support | Customer read/edit, notes, order read; no unrestricted export/financial data |
| Merchandiser | Products, collections, inventory, content; cost visibility separate |
| Marketing | Campaigns, segments, discounts, limited customer data; consent enforcement |
| Finance | Transactions, payouts, reports, refunds/credit as separately granted |
| Analyst | Read-only reports, masked PII by default |
| Developer | Integration/config permissions scoped; no implicit production PII access |

- Use secure staff authentication, MFA for sensitive roles, short-lived sessions, secure cookies/CSRF protection where applicable, rate limits, login monitoring and session revocation. Enforce RBAC server-side, per store and resource; verify object-level authorization on every ID; hide restricted fields and exports.
- Payment gateway hosted checkout/tokenization; no raw PAN/CVV. Verify webhook signatures, reject replays, reconcile with provider; manual paid requires source/reason and permission. Confirm large refunds, bulk exports, role changes, credit adjustments and publishing.
- Sanitize HTML and CSV, parameterize queries, validate input, restrict uploads, encrypted transport and storage, secret rotation, PII masking, private object storage. Do not use live customer data in demos/tests. Audit privileged operations; do not log full sensitive payloads.
- Monitoring: frontend errors, API latency/error rate, DB health, queue depth, provider sync, payment failures, reconciliation mismatches, email deliverability, storage and backup. Correlation IDs and sanitized logs; alert on actionable failures. Backups and tested restore; documented recovery objectives. Accessibility target WCAG 2.2 AA, keyboard-first flows, accessible tables/dialogs, focus restoration; responsive desktop/mobile. Set performance budgets and test against large data sets (e.g. 100k customers/products); avoid loading entire tables.

## 20. Delivery phases and acceptance tests

### Phase 1 — functional core

Admin shell, staff auth/RBAC, reusable data table and detail layout, product/variant/collection CRUD, locations/stock ledger, customers/profile/notes/timeline/import-export, checkout/order/draft/payment/fulfillment/refund, discounts, shipping/tax configuration, notifications, basic finance and analytics, store settings. Integrate with real storefront. If an existing commerce engine is present, map entities and reuse its transactional services rather than duplicating order/payment logic.

### Phase 2 — operational depth

Segments/RFM, returns/exchanges, shipping tracking/labels, transfers, purchase orders, suppliers, file library and content/menu editor, store credit/gift cards, detailed reports, payout reconciliation, privacy workflows, audit UI.

### Phase 3 — growth and extensions

Markets/catalogs/B2B, marketing and workflows, external channels, live analytics, advanced visual editor, integrations and multi-store (only if needed). Provider-specific features depend on approved account and available API. Release each module behind feature flags until end-to-end tested.

### Acceptance tests (minimum)

| ID | Scenario | Expected result |
|---|---|---|
| C01 | Add customer manually | Unique ID, validated contact, default non-opt-in, created event, visible in list |
| C02 | Two customers same name | Separate IDs and profiles; no automatic merge |
| C03 | Search/filter/select/export customers | Correct permitted records, page selection distinct from all matching, no hidden PII leak |
| C04 | Import CSV with duplicate/invalid rows | Preview, chosen conflict strategy, valid rows written once, error report |
| C05 | Open customer with draft-created order | Linked order, independent payment/fulfillment, correct totals, chronological events |
| C06 | Add internal comment with file | Authorized staff see it; storefront/customer cannot retrieve it |
| C07 | Unsubscribe while campaign queued | Marketing send suppressed at execution; consent history intact |
| C08 | Merge conflicting profiles | Preview and block unresolved conflicts; preserve history on permitted merge |
| O01 | Convert draft twice/retry | Exactly one order, one reservation, correct linked draft |
| O02 | Two simultaneous checkout attempts for last item | No oversell unless backorder policy explicitly permits |
| O03 | Partial fulfillment, pending payment | Correct independent statuses; only fulfilled stock decremented |
| O04 | Refund request timeout/retry | One gateway refund; pending until confirmed; ledger and timeline correct |
| O05 | Partial return/exchange | Quantity and refund limits enforced; correct restock/exchange accounting |
| P01 | Edit product price/title after sale | Historic order snapshot unchanged |
| P02 | Transfer partial receipt and replay | Counts correct at both locations; duplicate receipt ignored |
| D01 | Discount expiry and usage limit | Server rejects invalid code or exhausted quota at commit |
| F01 | Provider webhook duplicate/out of order | Idempotent reconciliation; no duplicated capture or payout |
| R01 | Support staff accesses finance URL directly | API denies; navigation and data export honor permissions |
| R02 | Cross-store ID request | Denied without exposing record existence |
| A01 | Compare report to underlying orders/refunds | Reconciles within stated definitions, currency and time zone |
| S01 | Save settings / publish storefront | Actual storefront configuration changes after validation; failures visible |
| S02 | Privacy erasure request | Verified workflow, permitted anonymization, retained legal ledger, integration propagation |

## 21. Definition of done and implementation handoff

For each route, deliver: actual navigable page, list/empty/loading/error states, working search/filter/sort/pagination where relevant, real server mutations, accessible creation/edit form, permission checks, linked detail views, audit/timeline, import/export if in scope, tests, and documented integration dependencies. No hardcoded demo values in production. No button should imply a feature that is not implemented; hide or clearly label unavailable integrations. Use the existing application's stack and schema when possible; this specification intentionally does not choose a framework/database. Initial task for coding agent: inspect repository and identify current capabilities, then create a route-by-route gap matrix and implement Phase 1 as complete vertical slices (database → service → API → admin UI → storefront behavior → tests).

## 22. Official reference reading

Reviewed 2026-12-15. References establish Shopify's functional patterns; this document uses an independent feature design and proposed custom routes rather than copied product screens. Navigation can differ by admin rollout, subscription, region and installed extensions.

- [Shopify admin navigation](https://help.shopify.com/en/manual/shopify-admin/shopify-admin-overview)
- [Store permissions](https://help.shopify.com/en/manual/your-account/users/roles/permissions/store-permissions) and [settings permissions](https://help.shopify.com/en/manual/your-account/users/roles/permissions/settings-permissions)
- [Customer management](https://help.shopify.com/en/manual/customers/manage-customers), [import/export](https://help.shopify.com/en/manual/customers/import-export-customers), [segments](https://help.shopify.com/en/manual/customers/customer-segmentation), [customer reports/RFM](https://help.shopify.com/en/manual/reports-and-analytics/shopify-reports/report-types/default-reports/customers-reports), [store credit](https://help.shopify.com/en/manual/customers/store-credit)
- [Orders](https://help.shopify.com/en/manual/fulfillment/managing-orders), [order details](https://help.shopify.com/en/manual/fulfillment/managing-orders/managing-order-details), [order status](https://help.shopify.com/en/manual/fulfillment/managing-orders/order-status), [drafts](https://help.shopify.com/en/manual/fulfillment/managing-orders/create-orders/index), [returns](https://help.shopify.com/en/manual/fulfillment/managing-orders/returns)
- [Products](https://help.shopify.com/en/manual/products), [inventory](https://help.shopify.com/en/manual/inventory-and-locations), [transfers](https://help.shopify.com/en/manual/inventory-and-locations/inventory-transfers), [purchase orders](https://help.shopify.com/en/manual/inventory-and-locations/purchase-orders)
- [Content](https://help.shopify.com/en/manual/custom-data/navigating-content), [menus](https://help.shopify.com/en/manual/online-store/menus-and-links), [themes](https://help.shopify.com/en/manual/online-store/themes/customizing-themes/theme-editor/features-overview)
- [Markets](https://help.shopify.com/en/manual/markets/getting-started/managing-markets), [B2B](https://help.shopify.com/en/manual/b2b), [B2B catalogs](https://help.shopify.com/en/manual/b2b/catalogs)
- [Marketing campaigns](https://help.shopify.com/en/manual/promoting-marketing/create-marketing/campaigns/creating-campaigns), [marketing performance](https://help.shopify.com/en/manual/promoting-marketing/analyze-marketing/marketing-performance), [automation reporting](https://help.shopify.com/en/manual/promoting-marketing/create-marketing/shopify-messaging/marketing-automations/reporting)
- [Finance](https://help.shopify.com/en/manual/finance/overview), [analytics](https://help.shopify.com/en/manual/reports-and-analytics/shopify-reports), [live view](https://help.shopify.com/en/manual/reports-and-analytics/shopify-reports/live-view)
- [Checkout](https://help.shopify.com/en/manual/checkout-settings), [customer accounts](https://help.shopify.com/en/manual/customers/customer-accounts), [privacy](https://help.shopify.com/en/manual/privacy-and-security/privacy/customer-privacy-settings), [data requests](https://help.shopify.com/en/manual/privacy-and-security/privacy/processing-customer-data-requests)
