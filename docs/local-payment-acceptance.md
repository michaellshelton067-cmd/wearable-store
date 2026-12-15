# Private sandbox payments

The payment path is off by default. It creates test transactions only and never fulfills Medusa orders. Use a local disposable PostgreSQL database and synthetic customers. No paid resources, domain changes, external tunnels or public webhook listeners are needed for local acceptance.

## Local regression

Use Node 22.23.5 and the existing dependency locks. Run these from the repository root. Set PAYMENT_TEST_URL to a disposable PostgreSQL URL on 127.0.0.1 for database wearable_payments_ci. The integration suite applies db/provider-payments.sql and keeps test transactions identified by random UUIDs.

```
npm test
npm test --prefix storefront
npm run build --prefix storefront
npm run test:accessibility --prefix storefront
node --test tests/provider-payments.integration.mjs
node storefront/scripts/payment-browser.mjs
```

The browser check uses local responses and a substitute Stripe SDK in an isolated browser context. It never loads external scripts or contacts a merchant. The database check exercises real locks, persisted state, duplicate events and signed Stripe fixtures. Run the existing connected suite separately with its disposable data. Checkout stays disabled in that suite.

## Optional connected sandbox rehearsal

Use [customer accounts](customer-accounts.md) and [test rates](sandbox-rates.md) with entered draft prices. The local customer migration also applies the payment schema. Configure CUSTOMER_AUTH_ENABLED, CHECKOUT_SANDBOX_ENABLED and PAYMENTS_SANDBOX_ENABLED as true only on a private disposable instance. Use the exact CUSTOMER_ALLOWED_ORIGIN. The server obtains the amount from the short-lived shipping and tax quote and accepts only the authenticated customer for that quote. One provider is bound at first attempt. A provider timeout requires a retry with that same provider.

* Stripe uses STRIPE_TEST_PUBLIC_KEY, STRIPE_TEST_SECRET_KEY and STRIPE_TEST_WEBHOOK_SECRET. Match the same test account and event destination. [Payment Element](https://docs.stripe.com/payments/payment-element) and [Express Checkout](https://docs.stripe.com/elements/express-checkout-element/accept-a-payment) share one intent. Wallets and installment eligibility depend on the test account, currency, device and domain. No wallet or installment eligibility has been demonstrated externally.
* PayPal uses PAYPAL_SANDBOX_CLIENT_ID, PAYPAL_SANDBOX_SECRET and PAYPAL_SANDBOX_WEBHOOK_ID. Use the [sandbox dashboard](https://developer.paypal.com/dashboard/applications/sandbox). Approval returns to the private checkout. Capture requires the customer's session and a matching approved order from the [Orders API](https://developer.paypal.com/docs/api/orders/v2/).
* Environment mode uses separate server settings. In admin-managed mode follow [the payment roadmap](payment-roadmap.md) for the independent runtime key and revision checks. Keep the admin vault encryption key out of the storefront. Never place server secrets in browser variables or logs.
* The two POST destinations are /api/checkout/webhook?provider=stripe and /api/checkout/webhook?provider=paypal. Stripe checks the exact body and timestamp. PayPal uses the sandbox verification API. Both reread provider state before advancing a known transaction. No endpoints have been registered externally.

With the same private configuration, run `node scripts/payment-operator.mjs list` for recent transactions, `node scripts/payment-operator.mjs reconcile UUID` for one provider lookup or `node scripts/payment-operator.mjs refund-full UUID` for an intentional full test refund. These commands require a local CUSTOMER_DATABASE_URL pointing to wearable_payments_ci or wearable_catalog. A timeout keeps the reservation. Reconcile before retrying. Unknown refund IDs lock out resubmission after an hour. Investigate mismatches at the provider. Use the gated admin approval workflow for custom amounts. The legacy full-refund command refuses active holds, prior partial refunds or an explicitly configured staff roster. No automatic settlement or shipment runs.

Unverified work includes real sandbox redirects, decline and delayed confirmation cases, external webhook delivery, merchant ownership, device eligibility and provider refunds. Keep live activation off.

## Admin transaction history

The Payments panel searches recorded transactions in 25-row pages. Open an internal payment ID for its full event history. Readers cannot view or search by gateway references. Only editors using managed sandbox credentials can request a current provider check. Refresh reads saved data. PAYMENT_EXPORT_ENABLED defaults off. When enabled an editor can export a confirmed, unchanged result page without gateway references or customer identifiers.

For disposable connected testing, the admin and customer migration must use the same local catalog database for the panel to see payment rows. If using separate databases, use the operator command against the payment database. Never grant the storefront access to admin credentials or the vault key.
