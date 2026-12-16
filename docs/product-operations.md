# Private product operations

Use isolated PostgreSQL copies and local Redis. Preserve the native Medusa order fixture as wearable_medusa_preprod05 and use its copy named wearable_medusa for product testing. Run the product identity comparison, then the backfill on wearable_product_ci with a matching copy of the legacy editorial documents. See [identity procedures](product-identity.md). Apply the Payload product_records migration. Use the Medusa CLI to run src/scripts/product-parity-ci.ts in the disposable product environment before the native product suite. It verifies each variant ID and SKU before aligning the test-only USD base price with the private quote. Keep this separate from the payment fixture.

## Review and recovery

Configure the private URLs, read credentials and distinct write credentials in the service environment. PRIVATE_PRODUCT_ORIGIN identifies the approved HTTPS internal origin. Keep product review independent of payment and customer staff credentials. No public origin is supported.

1. Review product fields, native identities, current stock, prices, routes, primary media and the per-language checklist. Never supply a stock estimate to bypass a missing native level.
2. Submit the saved revision from History. A different actor with approval may activate or choose a future time. The private revision stays outside published Medusa channels.
3. Set PRODUCT_PRIVATE_WORKER=true on a private admin process to poll due operations. The durable queue uses the database clock. A provider failure leaves a diagnostic and the previous projection. Use the same operation to reconcile, including after process restart. Verify native private_operation and the single immutable Payload revision before diagnosing a failed write. Do not manually replay stock, payment or order operations.
4. Restore earlier editorial values into a new draft with the administrator grant and a reason. Check changed and newly added fields, languages and prices separately. Re-submit for independent review. Existing inventory, order lines and payment history are never rolled back by this action.
5. Preserve both provider databases and the mapped catalog together before migration. Never restore an isolated catalog over newer native operations. Recheck identities, revision pointers and pending work on the restored copy before use.

## Private preview configuration and roles

At the private admin and Next server set PRODUCT_READ_TOKEN to a separate random 64-hex service credential. Only Next needs PRIVATE_PREVIEW_PASSWORD, another unique 64-hex value. Set PRODUCT_ADMIN_URL to the internal admin origin. Use Basic user preview on the authenticated internal HTTPS origin. Never put credentials in a link. The private /collection route lists confirmed products only. No public sitemap is served.

| Grant | Scope |
|---|---|
| read | Mapped products within the staff product list |
| commerce | Product identity proposals, matrix and physical attributes |
| content | Content, translations and review submission |
| media | Upload, rights inspection and gallery assignments |
| price | Native pricing, comparisons, costs and proposals |
| merchandise | Categories, collections and tags |
| seo | Metadata, topics, indexing intent and canonical policy |
| approval | Independent activation. Combine with media to review another actor's uploads |
| export | Revision-checked selected CSV, excluding cost and rights |
| archive | Withdraw product proposals and active views |
| administrator | All actions within scope, including restoration. Creation requires unrestricted scope |

Use scripts/product-restore-ci.mjs with STACK_CI_TEST=true, PGHOST=127.0.0.1, PGUSER=ci and the disposable database port. Quiesce fixture writers first. The test restores full archives to new random disposable databases, compares data dumps, then removes only those generated recovery databases. PostgreSQL may warn about circular references during checksum generation. The actual restore uses a full archive with constraints.

## Optional read-only data

Leave PRODUCT_EXTERNAL_READS unset for local operation. Only with separate data authorization, enable the value enabled and map explicitly approved external URLs by Medusa ID in PRODUCT_REPORT_TARGETS with url and offer fields. PRODUCT_VERIFIED_HOST must match. Internal URLs are rejected. No private draft URLs are derived or submitted. The Analytics tab requires SEO permission.

The optional transport uses [Search Analytics](https://developers.google.com/webmaster-tools/v1/searchanalytics/query) and [URL Inspection](https://developers.google.com/webmaster-tools/v1/urlInspection.index/inspect) with PRODUCT_SEARCH_READ_TOKEN, [CrUX](https://developer.chrome.com/docs/crux/api) with PRODUCT_CRUX_KEY, and [Merchant reporting](https://developers.google.com/merchant/api/reference/rest/reports_v1/accounts.reports/search) with PRODUCT_MERCHANT_ACCOUNT and PRODUCT_MERCHANT_TOKEN. Keep these credentials server-side. Tests inject fixture responses. Missing data stays null. No external account has been verified.

## Private change controls

- Keep the same actor, operation UUID and request on a timeout. Replayed product edits use the original request and redact the receipt against current permissions. A changed request needs a new operation and the latest revision. Resolve conflicts by comparing the saved fields before selecting any local value.
- To add a variant, use the product's existing option axes. Medusa links additional values to this product before creating native variants. A draft without verified prices or location stock cannot activate. A scheduled price proposal creates an inactive native USD list. Inspect the list ID and effective dates before any further action. The private workflow never publishes the list.
- The media reviewer can inspect the square WebP crop before approving. The original and rights record stay restricted. A missing derivative degrades to a text notice. An unavailable commerce provider prevents serving prices.
- Category decisions require unrestricted scope plus merchandise and approval grants. Reassign active references and resolve pending releases first. The decision invalidates affected readiness checks. Reopen the affected drafts to refresh them. A private category or collection facet needs one consistent approved introduction and available inventory.
- The Analytics tab can refresh authorized search observations. Only SEO staff can filter the last seven days of observations. Mapping changes invalidate prior results. Click changes use comparable 28-day periods. Staff specify their own impression and CTR cutoffs.
- The local inspector needs the internal Medusa read connection and preview password. It compares every rendered variant with current prices and stock. Never use an internet URL for a local inspection.
