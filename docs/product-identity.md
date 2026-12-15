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
