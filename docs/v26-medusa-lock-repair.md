# V26 — reproducible Medusa dependency repair

Both Railway and independent GitHub Actions confirmed npm EUSAGE. The original tested artifact had an incompatible hoisted ajv-formats and picomatch layout. Payload npm ci succeeded and its Neon database has ten tables and one completed migration; the Medusa database is still empty.

The V26 workflow regenerates the Medusa lockfile with the pinned Node 22.23.5 toolchain, requires npm ci to pass on that lockfile, builds and migrates against disposable PostgreSQL and Redis, runs the draft seed twice, verifies compiled runtime health and checks exactly 48 unique draft SKUs across six products. Only a successful job uploads the repaired lockfile. No dependency version overrides are guessed; no live database is modified by CI. Inspect and commit the resulting lockfile before retrying Neon initialization. Payload uses its committed migration and locked dependencies without generating a new migration.

No new Railway services, domains, paid subscriptions or checkout. Restore the previously verified administration service if the failed predeploy left its latest deployment unhealthy. Clear one-time initialization commands before ordinary deployments. 
