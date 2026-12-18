# V42–V43 release gates
- Require passing core, provider, security and full-stack CI at the same commit.
- Verify real test-mode Stripe Payments, Stripe Tax and Shippo credentials and responses.
- Verify authenticated customer checkout, server-owned order identity, persistent intent registration, webhook endpoint and customer-scoped order tracking.
- Verify Medusa order synchronization, inventory reservation, fulfillment, refunds and reconciliation.
- Verify staging database backups and restoration, monitoring, secret rotation and rollback.
- Require seller identity, asset rights, tax and shipping policies and explicit production release approval.
- Do not enable live payments, publish the storefront, modify DNS or deploy publicly before approval.
