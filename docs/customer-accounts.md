# Private customer accounts

Accounts are disabled unless the storefront has CUSTOMER_AUTH_ENABLED set to true. Enabling accounts leaves checkout and payments disabled. Use a private HTTPS origin and synthetic customers for the demo.

## Configuration

* CUSTOMER_DATABASE_URL points to the private session database. Apply db/customer-sessions.sql and db/customer-login-limits.sql before enabling the service. Both scripts support existing tables.
* CUSTOMER_ALLOWED_ORIGIN must match the browser origin exactly, without a trailing slash. HTTP works only on localhost or 127.0.0.1.
* MEDUSA_CUSTOMER_URL is the trusted Medusa origin. Use HTTPS outside loopback.
* MEDUSA_PUBLISHABLE_KEY identifies the storefront sales channel. Keep account configuration server-side.

The storefront uses Medusa email/password registration, then creates the customer profile and verifies credentials. Registration requires at least 12 characters and at most 72 UTF-8 bytes. Login and registration share five attempts per normalized email per 15 minutes. A partial failure after identity creation can require operator review in Medusa. Avoid retrying account creation indefinitely.

## Session behavior

The browser receives a Secure, HttpOnly, SameSite=Lax host cookie with a 24-hour lifetime. PostgreSQL holds its hash and the AES-GCM encrypted Medusa access token. The random cookie supplies the encryption key and the customer ID is authenticated alongside the ciphertext. Logout revokes the session and clears both the ciphertext and the cookie. Sessions created before the encrypted token column require a fresh login for order access.

Order history requests up to 50 orders through the authenticated Medusa store API. The application checks ownership on every returned row before rendering order number and order, payment and fulfillment states. If verification fails, no orders are shown.

## Verification

The connected CI runner uses a separate loopback storefront on port 3181 with accounts enabled. It creates two disposable customers, creates an order for one, verifies the other sees an empty list, checks cross-origin rejection and proves an old cookie fails after logout. The primary preview storefront continues to exercise disabled authentication. Run this suite only against disposable databases.
