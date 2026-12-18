# Storefront MVP freeze and integration roadmap

Work against `dev/full-stack-integration` (base `a30075d`). Keep the original Medusa/Payload ownership model, the private workspace and disabled live payments. No visual homepage builder, no public indexing or external submissions. The new storefront does not replace PAY-01–15 or PROD-01–26.

| Phase | Implementation and gate |
|---|---|
| SF-01 / SF-02 | Foundation candidate: independent responsive styles, consistent navigation on Next landing and native authenticated routes. Full visual review still pending. |
| SF-03 / SF-04 | Homepage candidate reads up to three approved products only with valid private credentials. Original ring fixtures are isolated under `/reference`, and `/collection` uses the active native release. Confirm provider-backed price/image parity in the actual stack. |
| SF-05 | `/browse` private keyword/category/availability/price browsing, deterministic pagination. Curated SEO facets remain separate. Load test a realistic catalog before acceptance. |
| SF-06 / SF-07 | Native detail and selectable variants (price/stock and accessible gallery navigation). Approved primary/detail/decorative media are revision-bound and scoped to the selected variant; no executable JS. Connected browser and actual CMS review remain; dedicated sizing guide content requires approval. |
| SF-08 | The local signed-in cart now uses native Medusa and a persistent customer mapping. The connected acceptance run covered add, update, removal, availability and isolation. Ambiguous creation still needs operator reconciliation. |
| SF-09 | Verified persistence across sign-in on a disposable stack. Guest checkout and order tracking acceptance remain open. |
| SF-10 | Delivery and tax estimates now use the owned test cart. External quote verification, duplicate-safe sandbox order creation and shipping handoff remain open. Live checkout remains disabled. |
| SF-11 | Approved contact, delivery, privacy, terms, returns and transactional notifications. Do not fabricate business details or policy terms. |
| SF-12 | Next build, mobile/desktop accessibility, connected Medusa and Payload, payment regression, backup and private release rehearsal. No deployment until approved. |

Native and storefront changes ship together: the storefront expects the approved collection projection to include `minAmount`, `maxAmount`, `available`, `category` and `image`. Missing/malformed data fails closed; the legacy fixtures never substitute for native product data. `/browse` remains authenticated and noindex; it does not expand the curated, index-intent facet allowlist. Native browse performs live reads for matching products; performance at catalog scale is not established. Existing product previews, redirects and images remain protected, and no new asset rights are implied.

Follow this private acceptance order on a Node 22.x system with the existing lockfile dependencies and disposable databases:

1. `npm test`, `npm test --prefix storefront`, `npm run build --prefix storefront`.
2. Run the connected product release/renderer suite and the existing payment integration regression with the real local disposable Medusa/Payload/PostgreSQL/Redis stack. Check anonymous denial and noindex, search/filter/price/stock parity, status codes, approved media, browser keyboard behavior and mobile layout. Test the homepage with and without Basic credentials. Verify native catalog outages do not show reference prices.
3. Rehearse recovery/rollback before changing any hosting. Do not enable production checkout, payments, guest accounts, promotion or public indexing as part of this task.

For the earlier catalog-only batch, revert the storefront and `src/product-browse.mjs`/`src/product-publication.mjs` together. Keep prior release snapshots and audits. No payment configuration changes are required.


## SF-07 / SF-08 review boundary (2026-12-17)

The gallery selector is a server-rendered GET navigation, not a JavaScript carousel. Only an active product release's assigned media positions are returned, never original asset IDs. A selected media derivative is tied to its exact release revision; the CMS still authorizes access and may return unavailable. No change to publication, approved assets, catalog visibility, payment settings or database schema.

## Signed-in cart on the disposable stack

The product form and `/cart` appear only with the local test configuration. Customer accounts and preview authorization are both required for cart access. The cart holds a single line per variant. Add preserves an existing quantity. Update sets an absolute quantity and Remove deletes a line. The subtotal excludes delivery and tax. There is no order completion or payment operation.

The private product service resolves an active release and its live USD price and stock. Medusa independently checks product visibility for the configured channel, region price, inventory and cart owner. Changed or unavailable lines can be removed. A direct PostgreSQL connection serializes operations by customer with a session advisory lock. A durable revision rejects stale forms. The application records an expected item digest before sending a write. After a lost response it checks the provider state before permitting more writes. A mismatched result or lost creation ID leaves the mapping blocked for review. Never retry these writes blindly.

### Local verification

1. Use disposable services on 127.0.0.1 only, Node 22, and isolated test credentials. Set `CI=true`, `STACK_CI_TEST=true`, `CUSTOMER_AUTH_ENABLED=true` and `NATIVE_CART_SANDBOX_ENABLED=true`. Use the existing private product preview configuration and customer session settings. Point `CUSTOMER_DATABASE_URL` at the disposable wearable_catalog database. Run `node scripts/migrate-customer-auth.mjs` to install the customer tables, including `db/customer-carts.sql`.
2. Set `MEDUSA_CART_URL` equal to the local `MEDUSA_CUSTOMER_URL`, and use the same single-channel test publishable key for `MEDUSA_CART_PUBLISHABLE_KEY` and `MEDUSA_PUBLISHABLE_KEY`. Configure `MEDUSA_CART_REGION_ID`, `MEDUSA_CART_CHANNEL_ID`, and a comma-separated `MEDUSA_CART_VARIANT_IDS` list. Use a synthetic test product visible only in that local channel, with an active private release and matching SKU, USD price and stock. No draft promotion occurs through the cart.
3. Run `npm test`, `npm test --prefix storefront`, and `npm run build --prefix storefront`. Point `CART_TEST_URL` to a separate disposable wearable_cart_ci database and run `node --test tests/customer-cart.integration.mjs`. The database suite simulates lost responses and tests lock contention in isolated schemas.
4. With the local services running, set `CART_TEST_PRODUCT_PATH` to the English product route and `CART_TEST_VARIANT_ID` to a configured variant with at least three units. Run `node scripts/verify-customer-cart.mjs` using Chrome or a Chromium executable specified in `CART_TEST_BROWSER`. The script registers two disposable accounts and tests the native cart through the storefront. It does not provision products, channels or provider credentials.

For rollback, switch off the test flag and revert the cart routes, customer mapping, adapter and form changes together. Retain any pending mapping until it has been reconciled. Never install the disposable fixture or run its migration against hosted data.

## Run the private storefront without the staff app

The two rogercms staff interfaces are the existing administration app and Payload editor. Both share the name and visual style. Their authentication remains independent. For a local admin session, run `npm run admin` in the repository root and use the loopback URL and temporary token from that terminal. Keep the token private. The customer storefront does not need it.

The standalone reader is opt-in on a disposable local stack. The database and Medusa remain shared services. Only the staff app may manage releases. The dedicated catalog reader returns the current product view and has no staff routes or diagnostic writes.

1. After initializing the private catalog schema, apply `db/storefront-catalog.sql` as the catalog owner. Use two dedicated login roles, neither an owner nor a member of privileged roles. Grant `USAGE` on schema `wearable_draft` and `SELECT` on `wearable_draft.storefront_releases` and `wearable_draft.storefront_withdrawals` to the catalog reader only. Use the separate customer role for `SELECT, INSERT, UPDATE` on `public.customer_sessions`, `public.customer_login_limits` and `public.sandbox_customer_carts` after the local customer migration. Never give either role direct catalog draft access.
2. Run `node catalog-server.mjs` in a separate environment with `CATALOG_DATABASE_URL` for the reader on 127.0.0.1, `STACK_CI_TEST=true`, a dedicated 64-character lowercase hex `PRODUCT_READ_TOKEN`, `MEDUSA_INTERNAL_URL` and `MEDUSA_INTERNAL_READ_TOKEN`. Omit staff, customer, owner, writer and general database credentials. The service binds to 127.0.0.1 on `CATALOG_PORT` (default 8197). Its startup check rejects table and column grants that would expose other public or draft relations.
3. For images, set a distinct random 64-character lowercase hex `PRODUCT_DERIVATIVE_TOKEN` on Payload and the reader. Set `PAYLOAD_INTERNAL_URL` on the reader. Keep `PRODUCT_ASSET_TOKEN` with the staff app and Payload. The new token permits only approved image derivatives. Verify with `node --test tests/catalog-images.integration.mjs` after a Payload build and migrations in disposable CI with the local ci user, a dedicated wearable_payload database and port 3098 free.
4. Configure Next with `PRODUCT_CATALOG_URL=http://127.0.0.1:8197` and the corresponding `PRODUCT_READ_TOKEN`. Keep the independent preview password and cart settings documented above. Set `CUSTOMER_DATABASE_URL` to the customer role. Remove `DRAFT_CATALOG_URL` and `PRODUCT_ADMIN_URL`. With the new setting present, a reader outage never redirects traffic to staff services. The legacy admin path remains supported in environments that omit the new setting.
5. With the staff admin stopped, check `/api/healthz` for `released-products` and run the signed-in cart check. Reverting to the old local configuration requires restoring the legacy environment and restarting Next. No environment changes are applied by pulling code.

## Cart estimates for SF-10

The signed-in cart can show a US test delivery form when the local cart is configured and `CHECKOUT_SANDBOX_ENABLED=true`, `SHIPPO_TEST_TOKEN`, `STRIPE_TEST_SECRET_KEY`, `SHIPPO_TEST_ORIGIN` and `SHIPPO_TEST_PARCEL` are provided. Use sandbox credentials only. The origin and parcel are server-side JSON objects for the existing test adapters. Use fictional addresses. Submission sends the address to both test providers. The estimate selects the lowest returned eligible rate with one configured parcel per unit, up to 20 units. This assumption is for testing, pending the merchant's shipping software.

The server checks quantities, stock, item amounts, owner and revision before and after rate requests. Quotes expire within five minutes. No external shipping label, payment, committed order or fulfillment is created. Leave the sandbox flag unset to disable estimates. A future order flow must revalidate the quote and prevent duplicate submissions.
