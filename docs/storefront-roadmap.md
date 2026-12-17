# Storefront MVP freeze and integration roadmap

Work against `dev/full-stack-integration` (base `a30075d`). Keep the original Medusa/Payload ownership model, the private workspace and disabled live payments. No visual homepage builder, no public indexing or external submissions. The new storefront does not replace PAY-01–15 or PROD-01–26.

| Phase | Implementation and gate |
|---|---|
| SF-01 / SF-02 | Foundation candidate: independent responsive styles, consistent navigation on Next landing and native authenticated routes. Full visual review still pending. |
| SF-03 / SF-04 | Homepage candidate reads up to three approved products only with valid private credentials. Original ring fixtures are isolated under `/reference`, and `/collection` uses the active native release. Confirm provider-backed price/image parity in the actual stack. |
| SF-05 | `/browse` private keyword/category/availability/price browsing, deterministic pagination. Curated SEO facets remain separate. Load test a realistic catalog before acceptance. |
| SF-06 / SF-07 | Native detail layout, existing metadata and schema, variant summary, responsive approved derivatives. Interactive variant selection, multiple gallery roles and sizing interaction remain. |
| SF-08 / SF-10 | Add the verified server-owned Medusa cart and order workflow to the approved product routes. Validate a draft product cannot become purchasable merely through a storefront request. Use disposable authorized test channels; retain the existing checkout gates. |
| SF-09 | Reuse customer accounts; test authenticated and guest checkout approach, owned order tracking and session recovery. |
| SF-11 | Approved contact, delivery, privacy, terms, returns and transactional notifications. Do not fabricate business details or policy terms. |
| SF-12 | Next build, mobile/desktop accessibility, connected Medusa and Payload, payment regression, backup and private release rehearsal. No deployment until approved. |

Native and storefront changes ship together: the storefront expects the approved collection projection to include `minAmount`, `maxAmount`, `available`, `category` and `image`. Missing/malformed data fails closed; the legacy fixtures never substitute for native product data. `/browse` remains authenticated and noindex; it does not expand the curated, index-intent facet allowlist. Native browse performs live reads for matching products; performance at catalog scale is not established. Existing product previews, redirects and images remain protected, and no new asset rights are implied.

Follow this private acceptance order on a Node 22.x system with the existing lockfile dependencies and disposable databases:

1. `npm test`, `npm test --prefix storefront`, `npm run build --prefix storefront`.
2. Run the connected product release/renderer suite and the existing payment integration regression with the real local disposable Medusa/Payload/PostgreSQL/Redis stack. Check anonymous denial and noindex, search/filter/price/stock parity, status codes, approved media, browser keyboard behavior and mobile layout. Test the homepage with and without Basic credentials. Verify native catalog outages do not show reference prices.
3. Rehearse recovery/rollback before changing any hosting. Do not enable production checkout, payments, guest accounts, promotion or public indexing as part of this task.

Rollback: revert the storefront changes and `src/product-browse.mjs`/`src/product-publication.mjs` together. There is no database migration. Keep prior release snapshots and audits. No payment configuration changes are required.
