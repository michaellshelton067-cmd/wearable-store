# V13 private catalog bridge

Enable DRAFT_CATALOG_READ_ENABLED=true on the existing private Railway admin service only after verification. The read-only GET /api/internal/catalog endpoint is restricted by the existing private hostname/origin guard and deliberately returns only SKU, finish ID, size, reference and entered draft prices, and revision. It has no write capability, credentials, GTIN, source note, cost, or exact inventory. Any other service on the same private network can read this projection; do not enable it if that network is shared with untrusted services.

A server-rendered storefront deployed in the same Railway environment may set DRAFT_CATALOG_URL=http://draft-admin.railway.internal:8080/api/internal/catalog (verify the actual hostname/port). The Next.js quote API then uses entered draft prices where available, with no silent fallback if the endpoint is unavailable. No commercial inventory or checkout is enabled.

Vercel cannot use Railway private DNS directly. Its protected preview deliberately stays in bundled-reference mode, without any admin credentials or public database proxy. A separate authenticated cross-cloud gateway or a private Railway storefront deployment is still required for browser access to database-backed quotes. Medusa and Payload are not installed by this revision.
