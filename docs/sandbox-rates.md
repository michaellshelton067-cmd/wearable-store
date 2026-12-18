# Private checkout estimates

Ordinary checkout validation reads the current private draft catalog when configured. It reports the reference subtotal separately and identifies mixed draft and reference prices. Validation alone never sends a destination to a shipping or tax service.

## Optional testing

Use only synthetic addresses and sandbox credentials. On a private test storefront with [customer accounts](customer-accounts.md) enabled, set CHECKOUT_SANDBOX_ENABLED to true. The server requires these additional environment variables.

| Variable | Expected value |
| --- | --- |
| SHIPPO_TEST_TOKEN | Shippo test token beginning with shippo_test_ |
| STRIPE_TEST_SECRET_KEY | Stripe test key beginning with sk_test_ |
| SHIPPO_TEST_ORIGIN | JSON object containing a synthetic US sender address in Shippo format |
| SHIPPO_TEST_PARCEL | JSON object describing one packaged unit, with dimensions, mass and units in Shippo format |

Sign in and use variants with entered draft prices. Enter a synthetic US delivery address and choose **Request sandbox rates**. The test assumes one parcel per unit, up to 20 parcels, and picks the lowest USD rate with a carrier and service. Stripe Tax receives the shipping amount and the extended item amounts. Quotes expire after at most five minutes. Requests share a per-customer limit of five attempts in 15 minutes, separate from login attempts.

The estimate does not authorize a payment, purchase a label, confirm stock or submit an order. Missing provider results leave the total unavailable. Test-service responses still need verification against actual sandbox accounts before acceptance.
