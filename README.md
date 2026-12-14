# Wearable Store

Private development repository for the wearable retail commerce project.

This commit contains the V10 core catalog and editorial modules, with draft-only tests and a local-only data model. It does not contain the full storefront, UI, supplier assets, deployment bundle, or production infrastructure. Import the remaining reviewed source before connecting automatic deployments.

All prices are reference values. Inventory, seller information, manufacturer identifiers, shipping and checkout remain unverified. Publication, live feeds and payments remain disabled.

Run core tests with Node.js 22.13+ and npm test. No external dependencies are required for this subset. Do not expose the interim SQLite database publicly.

Staging: Vercel protected catalog preview; Railway PostgreSQL and Redis staged, not running.
