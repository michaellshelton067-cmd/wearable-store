# V15 provider integration
The running draft database remains authoritative. No provider writes, public sales, customer data, order creation, external feeds or live checkout.

The administration workspace can check Medusa Store API product visibility and matching known SKUs, and Payload SEO collection counts. Configure only private Railway URLs and provider-issued scoped credentials. The Medusa publishable key must be attached to a dedicated staging sales channel. The Payload reader identity must have read-only collection access. No admin token is forwarded; redirects and non-private URLs are rejected. Status results do not include source records or credentials. An absent provider remains not_connected; bad credentials or malformed responses are unavailable, not connected.

The providers directory contains separate Medusa 2.23.1 build and Payload 3.96.0 configuration scaffolds. These are not deployed services. Medusa needs an isolated database and migration, Redis, secure secrets and a staging sales channel; do not point it at the existing draft database. Payload needs a separate database, reviewed schema migrations, Next.js REST/admin routes and secure first-user setup. Its current scaffold is configuration only, not a running CMS. Install reviewed dependencies and lockfiles before deployment. Do not grant public networking. The CI job builds Medusa and type-checks Payload; it does not prove either provider starts or responds in a real environment.

References:
- https://docs.medusajs.com/learn/update
- https://docs.medusajs.com/learn/deployment/general
- https://docs.medusajs.com/api/store/publishable-api-key
- https://payloadcms.com/docs/getting-started/installation
- https://payloadcms.com/docs/authentication/api-keys
