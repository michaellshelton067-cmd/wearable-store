# Storefront MVP freeze and integration roadmap

Work against `dev/full-stack-integration` (base `a30075d`). Keep the original Medusa/Payload ownership model, the private workspace and disabled live payments. No visual homepage builder, no public indexing or external submissions. The new storefront does not replace PAY-01–15 or PROD-01–26.

| Phase | Implementation and gate |
|---|---|
| SF-01 / SF-02 | Foundation candidate: independent responsive styles, consistent navigation on Next landing and native authenticated routes. Full visual review still pending. |
| SF-03 / SF-04 | Homepage candidate reads up to three approved products only with valid private credentials. Original ring fixtures are isolated under `/reference`, and `/collection` uses the active native release. Confirm provider-backed price/image parity in the actual stack. |
| SF-05 | `/browse` private keyword/category/availability/price browsing, deterministic pagination. Curated SEO facets remain separate. Load test a realistic catalog before acceptance. |
| SF-06 / SF-07 | Native detail and selectable variants (price/stock and accessible gallery navigation). Approved primary/detail/decorative media are revision-bound and scoped to the selected variant; no executable JS. Connected browser and actual CMS review remain; dedicated sizing guide content requires approval. |
| SF-08 / SF-10 | Partial SF-08: isolated Medusa HTTP cart adapter with mocked create/read/absolute quantity/remove tests. No storefront route or persistent ownership mapping yet. Next: wire the verified customer session, durable customer-to-cart mapping and serialized writes, prove the native product/region/channel/stock/price contract on disposable Medusa, and then attach private cart controls. SF-10 order creation remains gated. Draft products cannot be made purchasable via this storefront. |
| SF-09 | Reuse customer accounts; test authenticated and guest checkout approach, owned order tracking and session recovery. |
| SF-11 | Approved contact, delivery, privacy, terms, returns and transactional notifications. Do not fabricate business details or policy terms. |
| SF-12 | Next build, mobile/desktop accessibility, connected Medusa and Payload, payment regression, backup and private release rehearsal. No deployment until approved. |

Native and storefront changes ship together: the storefront expects the approved collection projection to include `minAmount`, `maxAmount`, `available`, `category` and `image`. Missing/malformed data fails closed; the legacy fixtures never substitute for native product data. `/browse` remains authenticated and noindex; it does not expand the curated, index-intent facet allowlist. Native browse performs live reads for matching products; performance at catalog scale is not established. Existing product previews, redirects and images remain protected, and no new asset rights are implied.

Follow this private acceptance order on a Node 22.x system with the existing lockfile dependencies and disposable databases:

1. `npm test`, `npm test --prefix storefront`, `npm run build --prefix storefront`.
2. Run the connected product release/renderer suite and the existing payment integration regression with the real local disposable Medusa/Payload/PostgreSQL/Redis stack. Check anonymous denial and noindex, search/filter/price/stock parity, status codes, approved media, browser keyboard behavior and mobile layout. Test the homepage with and without Basic credentials. Verify native catalog outages do not show reference prices.
3. Rehearse recovery/rollback before changing any hosting. Do not enable production checkout, payments, guest accounts, promotion or public indexing as part of this task.

Rollback: revert the storefront changes and `src/product-browse.mjs`/`src/product-publication.mjs` together. There is no database migration. Keep prior release snapshots and audits. No payment configuration changes are required.


## SF-07 / SF-08 review boundary (2026-12-17)

The gallery selector is a server-rendered GET navigation, not a JavaScript carousel. Only an active product release's assigned media positions are returned, never original asset IDs. A selected media derivative is tied to its exact release revision; the CMS still authorizes access and may return unavailable. No change to publication, approved assets, catalog visibility, payment settings or database schema.

The new `src/native-sandbox-cart.mjs` is an internal adapter, not a checkout UI or registered endpoint. It requires `CI=true`, `STACK_CI_TEST=true`, `NATIVE_CART_SANDBOX_ENABLED=true` and an explicit loopback Medusa origin (`MEDUSA_CART_URL`), restricted test publishable key, region, channel and variant allowlist (the `MEDUSA_CART_*` variables in that module). Never configure it on hosted services. Do not use production product IDs or credentials. The future caller must use authenticated customer sessions, a persistent server-side cart ID mapping, per-cart serialized writes and a verified active-release offer resolver. Native cart scope, customer, currency, quantity, stock, product visibility under the test key and unit amounts are checked. No caller-supplied price, payment or completion operation. The key must be demonstrably limited to the intended single test channel: the upstream Medusa API does not enforce channel availability during item addition itself. See https://docs.medusajs.com/resources/storefront-development/cart/create and https://docs.medusajs.com/resources/storefront-development/cart/manage-items.

Before any endpoint is enabled, run a real disposable native HTTP cart suite, verify exact provider response fields, prove unauthorized/draft/unlisted products cannot be added or read across accounts/channels, and implement durable reconciliation of timeout or rejected-price outcomes (a native mutation may already have occurred before a failed response check). Do not automatically retry ambiguous mutations. No cart adapter is reachable from browser routes in this batch. No hosted CI or production release.

Rollback: revert the gallery publication/renderer and their tests together; remove the unwired cart adapter and tests. No migration or provider state change was performed.
