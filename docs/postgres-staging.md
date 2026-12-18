# V11 PostgreSQL draft storage

The administration service remains loopback-only. This is an optional database adapter, not a Medusa migration or a cloud admin release.

- SQLite remains the default.
- The PostgreSQL adapter uses a separate wearable_draft schema, safe parameterized values, allowlisted update columns, row locks, revision checks, unique GTINs and transactional audit writes.
- On first startup it creates the schema and seeds 48 draft variants and 6 blank editorial records. Repeated initialization does not overwrite edits.
- Existing SQLite edits are NOT copied automatically. Back up the local database and review the record-transfer plan before changing storage.
- Install the pinned pg dependency; configure DRAFT_STORAGE=postgres and DATABASE_URL through a protected local environment, then run npm run admin.
- The connection must be supplied by the database owner; do not commit credentials or use an unverified TLS configuration.
- The separate GitHub workflow uses a disposable PostgreSQL 18 container and synthetic credentials. It does not touch Railway or production data.
- Keep the service on loopback until secure cloud authentication, TLS, secret management, networking, backups and release review are configured.
- Checkout, commercial product feeds and publishing remain disabled.
