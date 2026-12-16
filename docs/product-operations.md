# Private product operations

Use isolated PostgreSQL copies and local Redis. Preserve the native Medusa order fixture as wearable_medusa_preprod05 and use its copy named wearable_medusa for product testing. Run the product identity comparison, then the backfill on wearable_product_ci with a matching copy of the legacy editorial documents. See [identity procedures](product-identity.md). Apply the Payload product_records migration. Use the Medusa CLI to run src/scripts/product-parity-ci.ts in the disposable product environment before the native product suite. It verifies each variant ID and SKU before aligning the test-only USD base price with the private quote. Keep this separate from the payment fixture.

## Review and recovery

Configure the private URLs, read credentials and distinct write credentials in the service environment. PRIVATE_PRODUCT_ORIGIN identifies the approved HTTPS internal origin. Keep product review independent of payment and customer staff credentials. No public origin is supported.

1. Review product fields, native identities, current stock, prices, routes, primary media and the per-language checklist. Never supply a stock estimate to bypass a missing native level.
2. Submit the saved revision from History. A different actor with approval may activate or choose a future time. The private revision stays outside published Medusa channels.
3. Set PRODUCT_PRIVATE_WORKER=true on a private admin process to poll due operations. The durable queue uses the database clock. A provider failure leaves a diagnostic and the previous projection. Use the same operation to reconcile, including after process restart. Verify native private_operation and the single immutable Payload revision before diagnosing a failed write. Do not manually replay stock, payment or order operations.
4. Restore earlier editorial values into a new draft with the administrator grant and a reason. Check changed and newly added fields, languages and prices separately. Re-submit for independent review. Existing inventory, order lines and payment history are never rolled back by this action.
5. Preserve both provider databases and the mapped catalog together before migration. Never restore an isolated catalog over newer native operations. Recheck identities, revision pointers and pending work on the restored copy before use.
