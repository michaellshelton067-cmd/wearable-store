# Private Railway staging runtime

This revision prepares a private admin service, not a public production store.

- Deploy from the reviewed branch with Node 22 and npm start. Keep the Railway service without a public domain or TCP proxy.
- Set ADMIN_MODE=railway-private, DRAFT_STORAGE=postgres, DATABASE_URL to the private Postgres service reference, and a random 64-character lowercase hexadecimal ADMIN_ACCESS_TOKEN using the service's protected variables. Generate the token with a secure password generator or openssl rand -hex 32. Never commit it or paste it into a chat.
- PORT is supplied by Railway. RAILWAY_PRIVATE_DOMAIN is supplied by Railway.
- The runtime fails closed without these settings, or if Railway exposes a public domain or TCP proxy. The private health check at /healthz tests the database and reports only readiness. Administration uses bearer authentication, exact host and origin checking, and no token logging in cloud mode.
- Access is restricted to the private network; there is no public admin browser URL. A separately designed authenticated gateway would be required for remote browser use.
- SQLite remains the default for local development. Existing SQLite data is not transferred automatically. No commercial feeds, checkout or indexing are enabled.
- The Railway configuration does not deploy anything by itself. Review the branch and staging plan before applying changes that can incur usage charges.

## Read-only admin sessions

An optional ADMIN_READER_TOKEN enables read-only access to the same private operational records, including costs, audit entries and order summaries. Give it only to trusted staff who need that visibility. Generate a separate random 32-byte lowercase hex token and keep both tokens in the private service environment. Omit ADMIN_READER_TOKEN to disable reader sessions. Restart the service after rotating either token.

Reader sessions may view records, compare inventory, inspect previous media revisions and run the contribution calculator. Only editor sessions can change drafts. The server checks each request. Browser controls reflect the role returned by GET /api/admin/session.
