# Wearable Store

Private development repository for the wearable retail commerce project.

## Local administration

Use Node.js 22.13+ and run npm test followed by npm run admin. Open http://127.0.0.1:4174 and enter the local session token shown in your terminal. The server binds to loopback only. Never expose this interim SQLite service or its token to the public internet.

Catalog, SEO drafts, inventory, contribution calculations, and audit history are stored locally. The original V10 archive remains the complete storefront source; the current repository contains its core and adapted administration modules, not the full storefront, media or production commerce backend.

All prices are reference values. Inventory, seller information, manufacturer identifiers, shipping and checkout remain unverified. Publication, live feeds and payments remain disabled.

Staging: protected Vercel catalog preview; Railway PostgreSQL and Redis staged, not running.
