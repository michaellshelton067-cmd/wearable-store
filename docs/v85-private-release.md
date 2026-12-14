# V85 private release candidate

This candidate is a private development release, not a commercial launch. No payment, fulfillment, publishing, or advertising activation is implied.

## Optional runtime configuration

| Flag | Dependency | Default |
|---|---|---|
| BUSINESS_RECORDS_ENABLED | Dedicated catalog PostgreSQL | false |
| INTELLIGENCE_ENABLED | BUSINESS_RECORDS_ENABLED | false |
| INTERNAL_WORKER_ENABLED | INTELLIGENCE_ENABLED and maintenance writes unpaused | false |
| AGGREGATE_CACHE_ENABLED | Private redis:6379 endpoint | false |
| AI_CONTENT_ENABLED | OPENAI_API_KEY and AI_CONTENT_MODEL | false |

The intelligence schema is additive and initialized only when business records and intelligence are enabled. Supplier observations are not verified inventory; the worker computes reports without modifying canonical stock or sending external messages. The AI endpoint sends only reference catalog labels, descriptions and size arrays to the configured provider. It requires explicit enabling, has output limits and human review; it does not automatically publish. Provider API usage may incur charges.

## Release gates

1. Core tests, storefront build and integrated sandbox, business, and intelligence acceptance checks pass on the candidate commit.
2. Take and verify a complete database backup, including business and intelligence tables if enabled. The catalog JSON snapshot alone is insufficient.
3. Validate dedicated TLS database connections, loopback-bound application ports and immutable container images.
4. Confirm private runtime health with all 48 catalog variants and checkout disabled.
5. Verify Redis outage fallback, no inventory writeback, queue recovery and owner-only data access.
6. Keep existing release images and configuration available; use the guarded release-switch utility only with explicit operator approval. Additive schema changes are not reversed by image rollback.
7. Commercial launch is a separate decision requiring verified supplier rights, real inventory and prices, compliant shipping/returns policies, approved payment and email integrations, privacy review and external provider verification.

No production database migration or paid provider request was performed by this release preparation.
