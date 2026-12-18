# Private catalog identity comparison

Run `node scripts/product-identity.mjs` with PGPORT and PGPASSWORD for the disposable loopback ci account. Each connection forces read-only SQL. Exit 1 means the snapshot cannot be imported. Run again immediately before migration. Independent provider snapshots confer no permission to activate.

| Source | Identity | Other fields and limits |
| --- | --- | --- |
| catalog/products.json and commerce | finish id and size generate SKU | USD reference cents only |
| wearable_draft.variants | SKU, finish label and size | proposed retail, GTIN, stock, cost, source and revision |
| wearable_draft.editorial and product_media | page_id matches finish id | title, description, keyword and schematic view, alt and caption have separate revisions |
| Medusa | draft-or5- handle suffix maps to finish id, SKU resolves native product and variant IDs | live rows only, native commerce owns prices and availability |
| Payload seo_pages | page_id and legacy implicit en resolve document ID | title, description and keyword, no native ID or locale column yet |
| Next catalog | finish id and size | /oura-ring-5/{finish}?size={size}, private fallback metadata |

On the disposable snapshot at 7892875 the report counted 48 expected variants, 16 fully linked and 32 missing only Payload. Black, stealth, brushed-silver and deep-rose each lack one English document covering eight variants. No extra SKUs. Do not infer approval from fallback metadata. No rights, notes, secrets or costs are part of the comparison.

## Draft access

The product API needs PostgreSQL, a mapped product and both the existing admin bearer and X-Product-Staff. Configure PRODUCT_STAFF server-side as a JSON array of objects. Each has a unique id, digest (lowercase SHA-256 hex of an independent random 64-hex credential), products (explicit native IDs or "*" for all) and grants. Rotate by replacing the digest. Never put credentials in a URL.

Give every user read. Add commerce, content, media, price, merchandise or seo for the corresponding proposal fields. Reserve approval, export and archive for their own actions. administrator grants every action within the assigned products. A reader bearer caps access at read. When staff is configured, the legacy editor requires unrestricted product administrator credentials for legacy mutations. The new API fails closed without staff configuration. Edits require the current revision, a fresh operation UUID and a reason. Proposal edits do not change provider data.

## Private physical drafts

Configure a distinct MEDUSA_PRODUCT_DRAFT_TOKEN on the private admin and Medusa, separate from the read credential. Creation requires commerce and unrestricted object scope. With no token, creation fails closed. A product_creation row stores the request before the provider call. Retry the identical request with its original UUID to reconcile the deterministic private handle. A different request with the same UUID conflicts. Archive changes proposal status only. No channel is added, and no order or inventory record is rewritten.

For disposable native tests build Medusa, preserve the original loopback wearable_medusa fixture as wearable_medusa_preprod05 and clone it back under the original name. With the full-stack CI environment and Redis, run node --test tests/product-native.integration.mjs separately from connected fixture checks. Keep the modified copy with its matching wearable_product_ci data. Restore the original fixture name before repeating the six-finish stack test.

## Asset review

Use the same independent random PRODUCT_ASSET_TOKEN in the private admin and Payload. Keep PAYLOAD_READER_KEY separate. Originals and rights remain restricted. The test uses generated rectangles without client assets. Only staff with media may upload and view the library. A different actor with both media and approval must confirm rights. Reassign a previously approved asset to restore it. The initial library lists up to 50 records per product. Uploaded PNG, JPEG or WebP files are capped at 2 MB and 12 million pixels.
