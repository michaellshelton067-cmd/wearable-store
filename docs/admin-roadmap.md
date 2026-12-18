# Admin roadmap and route gaps

Proposed numbering derived from the phases in [the supplied specification](ECOMMERCE_ADMIN_SPEC.md). These are work areas, not completion claims. V71 through V88 cover the core, V89 through V94 deepen operations, V95 through V98 are optional extensions and V99 through V100 cover acceptance.

| Version | Work |
|---|---|
| V71 | Route inventory and acceptance gaps |
| V72 | Workspace navigation, search and session controls |
| V73 | Staff authorization, audit and private profile access |
| V74 | Customer list, filtering and pagination |
| V75 | Manual profiles, notes, tags and revision history |
| V76 | Validated CSV import and scoped export |
| V77 | Customer identity links, addresses and consent |
| V78 | Product lifecycle, variants and collections |
| V79 | Locations, availability and stock movements |
| V80 | Order list, details and checkout recovery |
| V81 | Draft orders and conversion |
| V82 | Payment verification, refunds and provider reconciliation |
| V83 | Fulfillment, shipments and tracking |
| V84 | Discount eligibility and usage |
| V85 | Checkout, shipping and tax settings |
| V86 | Store settings, staff and notifications |
| V87 | Finance and transaction reporting |
| V88 | Analytics, home metrics and reports |
| V89 | Privacy, retention and audit operations |
| V90 | Media, content and menus |
| V91 | Returns and exchanges |
| V92 | Transfers, suppliers and procurement |
| V93 | Segments, RFM and merge review |
| V94 | Gift cards and store credit |
| V95 | Markets, catalogs and companies |
| V96 | Marketing and consent enforcement |
| V97 | External sales channels |
| V98 | Apps, integrations and event delivery |
| V99 | Security, accessibility and recovery rehearsal |
| V100 | Private connected demonstration and handover |

## Route coverage

The paths below are targets. Existing panels remain accessible at / and /admin. Only the customer screens have dedicated nested URLs. Pending means no matching admin screen. Native provider capabilities can exist independently.

| Target | Work | Current coverage or gap |
|---|---|---|
| /admin | V72 | Workspace with live draft counts and section/SKU search. Sales KPIs pending. |
| /admin/orders | V80 | Monitor only. No operational order list yet. |
| /admin/orders/new | V81 | Pending. Create order / draft |
| /admin/orders/drafts | V81 | Pending. Draft orders |
| /admin/orders/drafts/:draftId | V81 | Pending. Draft detail / invoice |
| /admin/orders/abandoned-checkouts | V80 | Pending. Abandoned checkouts |
| /admin/orders/abandoned-checkouts/:checkoutId | V80 | Pending. Checkout detail |
| /admin/orders/returns | V91 | Pending. Returns & exchanges [Advanced queue] |
| /admin/orders/returns/:returnId | V91 | Pending. Return detail |
| /admin/orders/shipments | V83 | Pending. Fulfillment / shipping queue [Advanced] |
| /admin/orders/:orderId | V80 | Pending. Order detail / edit / refund / fulfill |
| /admin/products | V78 | Draft SKU table only. Product lifecycle pending. |
| /admin/products/new | V78 | Pending. Add product |
| /admin/products/collections | V78 | Pending. Collections |
| /admin/products/collections/:collectionId | V78 | Pending. Collection editor |
| /admin/products/inventory | V79 | Reconciliation panel. No adjustment UI. |
| /admin/products/inventory/:variantId | V79 | Pending. Stock detail / history |
| /admin/products/transfers | V92 | Pending. Transfers [Advanced] |
| /admin/products/transfers/:transferId | V92 | Pending. Transfer detail |
| /admin/products/purchase-orders | V92 | Pending. Purchase orders [Advanced] |
| /admin/products/purchase-orders/:poId | V92 | Pending. PO detail |
| /admin/products/suppliers | V92 | Pending. Suppliers [Custom extension] |
| /admin/products/gift-cards | V94 | Pending. Gift cards [Advanced] |
| /admin/products/gift-cards/:giftCardId | V94 | Pending. Gift card detail |
| /admin/products/:productId | V78 | Pending. Product detail |
| /admin/products/:productId/variants/:variantId | V78 | Revision checked draft editor in workspace. No dedicated URL. |
| /admin/customers | V74 | Editor-only manual profiles, server search, tag filter, sort and paging. No bulk actions or Medusa account link. |
| /admin/customers/new | V75 | Name or contact, tags, note and duplicate checks. No addresses or consent capture. |
| /admin/customers/segments | V93 | Pending. Customer segments |
| /admin/customers/segments/:segmentId | V93 | Pending. Segment editor / matching customers |
| /admin/customers/companies | V95 | Pending. B2B companies [Advanced] |
| /admin/customers/companies/:companyId | V95 | Pending. Company / locations / contacts |
| /admin/customers/:customerId | V75 | Contact edits and field history. Order links, spend, comments and attachments pending. |
| /admin/customers/:customerId/orders | V77 | Pending. All customer orders |
| /admin/customers/:customerId/addresses | V77 | Pending. Address book (modal or page) |
| /admin/customers/:customerId/store-credit | V94 | Pending. Credit history [Advanced] |
| /admin/marketing | V96 | Pending. Marketing / Growth [Advanced] |
| /admin/marketing/campaigns | V96 | Pending. Campaigns |
| /admin/marketing/campaigns/:campaignId | V96 | Pending. Campaign detail |
| /admin/marketing/attribution | V96 | Pending. Channel performance |
| /admin/marketing/automations | V96 | Pending. Messaging / workflows |
| /admin/marketing/automations/:workflowId | V96 | Pending. Workflow editor / runs |
| /admin/marketing/audiences | V96 | Pending. Links to customer segments |
| /admin/discounts | V84 | Pending. Discounts [Core] |
| /admin/discounts/new | V84 | Pending. Create discount |
| /admin/discounts/:discountId | V84 | Pending. Discount editor / usage |
| /admin/content | V90 | Editorial drafts and CMS comparison. No general content list. |
| /admin/content/files | V90 | Catalog media versions only. |
| /admin/content/metaobjects | V90 | Pending. Structured content entries |
| /admin/content/metaobjects/:definitionId/:entryId | V90 | Pending. Entry editor |
| /admin/content/menus | V90 | Pending. Navigation menus |
| /admin/content/blog-posts | V90 | Pending. Blog posts / blogs |
| /admin/markets | V95 | Pending. Markets [Advanced] |
| /admin/markets/catalogs | V95 | Pending. Catalogs / price lists |
| /admin/markets/:marketId | V95 | Pending. Market settings |
| /admin/finances | V87 | Pending. Finances [Core overview] |
| /admin/finances/transactions | V87 | Sandbox transaction panel. No settlement records. |
| /admin/finances/payouts | V87 | Pending. Provider settlements [Integration] |
| /admin/finances/payouts/:payoutId | V87 | Pending. Payout reconciliation |
| /admin/finances/disputes | V87 | Pending. Chargebacks [Integration] |
| /admin/finances/statements | V87 | Pending. Financial exports |
| /admin/analytics | V88 | Pending. Analytics [Core overview] |
| /admin/analytics/reports | V88 | Pending. Reports library |
| /admin/analytics/reports/:reportId | V88 | Pending. Report explorer |
| /admin/analytics/live-view | V88 | Pending. Live traffic [Advanced] |
| /admin/sales-channels | V97 | Pending. Sales channels [Integration] |
| /admin/sales-channels/online-store | V97 | Private Next.js storefront. No channel configuration. |
| /admin/sales-channels/online-store/themes | V97 | Pending. Theme library / deployment |
| /admin/sales-channels/online-store/editor | V97 | Excluded by project scope. No visual homepage builder. |
| /admin/sales-channels/online-store/pages | V97 | Pending. Static pages / detail editor |
| /admin/sales-channels/online-store/preferences | V97 | Pending. SEO / social / password |
| /admin/sales-channels/google | V97 | Pending. Google Merchant Center connector |
| /admin/sales-channels/meta | V97 | Pending. Facebook / Instagram connector |
| /admin/sales-channels/pos | V97 | Pending. Point of sale (optional) |
| /admin/sales-channels/:channelId | V97 | Pending. Channel configuration / health |
| /admin/apps | V98 | Pending. Apps / integrations [Integration] |
| /admin/apps/installed | V98 | Pending. Installed apps |
| /admin/apps/webhooks | V98 | Pending. Event subscriptions / delivery logs |
| /admin/apps/:appId | V98 | Pending. App configuration / scopes |
| /admin/settings | V86 | Pending. Settings [Core + Advanced] |
| /admin/settings/general | V86 | Pending. Store details / standards |
| /admin/settings/organization | V86 | Pending. Multi-store (optional) |
| /admin/settings/plan | V86 | Pending. Platform plan (only if SaaS) |
| /admin/settings/billing | V86 | Pending. Platform bills (only if SaaS) |
| /admin/settings/users | V73 | Pending. Staff / invitations |
| /admin/settings/roles | V73 | Two fixed roles. No staff policy editor. |
| /admin/settings/payments | V82 | Encrypted sandbox connections in workspace. Runtime credentials separate. |
| /admin/settings/checkout | V85 | Pending. Checkout configuration |
| /admin/settings/customer-accounts | V86 | Pending. Account authentication / branding |
| /admin/settings/shipping | V85 | Pending. Shipping and delivery |
| /admin/settings/taxes | V85 | Pending. Taxes and duties |
| /admin/settings/locations | V79 | Pending. Warehouses / fulfillment locations |
| /admin/settings/apps-and-channels | V86 | Pending. Integration management |
| /admin/settings/domains | V86 | Pending. Domains / DNS / TLS |
| /admin/settings/customer-events | V86 | Pending. Pixels / event tracking |
| /admin/settings/notifications | V86 | Pending. Email/SMS templates / logs |
| /admin/settings/custom-data | V86 | Pending. Metafield / metaobject definitions |
| /admin/settings/languages | V86 | Pending. Languages / translations |
| /admin/settings/privacy | V89 | Pending. Consent / data requests |
| /admin/settings/policies | V86 | Pending. Legal policy documents |
| /admin/settings/audit-log | V89 | Recent draft changes and separate profile timelines. No unified log. |

## Local customer acceptance

Use the PostgreSQL admin and set ADMIN_CUSTOMERS_ENABLED=true only for an isolated development database. The feature defaults off, and CATALOG_WRITES_PAUSED=true prevents profile changes. The admin initializes the schema under its existing migration lock. Connect with the editor role at /admin/customers or /admin/customers/new. A reader cannot request a profile, run a search or access notes. Disconnect clears this browser session. It does not revoke the shared staff credential.

Search uses a POST body to avoid putting contact terms into URLs. Pages contain 20 rows with a UUID tie-break. Duplicate normalized emails or international numbers are blocked, while matching names are allowed. Events store the editor role and changed field names. Individual staff attribution and granular CRM roles remain open. There is no marketing subscription, automatic Medusa account association or public customer projection. The catalog-only migration tool does not migrate customer profiles.

For repeatable local verification set CRM_TEST_URL to a disposable database named wearable_crm_ci at 127.0.0.1 and run the following commands on Node 22. The browser suite creates synthetic records and leaves them in that test database.

    npm test
    node storefront/scripts/customer-admin-browser.mjs
