# Security remediation

## Scope and release boundary

This remediation is maintained on `security/remediation-2026-12-30`, based on `dev/full-stack-integration`. It is a code-only branch. Do not merge, deploy, apply database migrations to a hosted environment, expose public services, alter DNS, or enable live payments without separate approval.

## Implemented changes in this branch

- Admin pages and admin JavaScript/CSS are now behind a short-lived HttpOnly server session. The unauthenticated route serves a dedicated login page. Internal catalog/editorial projections require a session.
- Customer checkout status polling performs provider inspection only. It no longer invokes the state-reconciliation writer. A PayPal capture command may still be requested, but the response is inspection-only and cannot persist a paid state. Verified webhook delivery processing remains the path that persists provider payment state.
- Payload media actor identity is now supplied in a short-lived HMAC-signed assertion from the trusted product service, bound to actor, product, action and expiry. Approval permission is action-bound; uploader self-approval is denied.
- Customer login throttling now applies a per-email limit and, when explicitly configured, a per-client-IP limit. Forwarded IP values are trusted only when `CUSTOMER_TRUSTED_PROXY_HOPS` is set to a valid hop count.
- A separately applied PostgreSQL migration enables and forces row-level security on all existing `wearable_draft` tables. The application pool sets its private service context at connection startup. Production startup rejects database roles with superuser or BYPASSRLS privileges and refuses to start unless every table has forced RLS and the expected service-only policy.

## Required environment configuration

- Set the same random 32-byte hex `PRODUCT_ASSET_IDENTITY_SECRET` in the trusted product service and private Payload service. Do not expose it to browsers.
- Set `CUSTOMER_TRUSTED_PROXY_HOPS` only to the exact number of trusted reverse proxies in front of the customer login endpoint. Leave unset if the proxy chain is not known.
- Apply `db/002-security-rls.sql` to the private application database during a separately approved migration window before deploying this branch. It is deliberately not executed by application startup; production startup verifies the policy is present and complete.
- Apply `db/customer-login-limits.sql` to the customer-authentication database during a separately approved migration window before enabling customer login/registration with this limiter. The checked-in migration helper is restricted to disposable local CI databases; do not run it against production.
- The runtime PostgreSQL role must be non-superuser and must not have BYPASSRLS. Confirm its table ownership/privileges and apply the migration only through an approved migration window. The RLS service context is a backend trust boundary, not a substitute for parameterized SQL or per-customer authorization.
- Admin sessions are signed, eight-hour HttpOnly cookies derived from the editor or reader access token. They work across replicas sharing the same token and are invalidated by token rotation; private-mode cookies are always Secure.

## Audit dispositions

| Control | Disposition |
|---|---|
| Admin route authorization | Implemented in source; regression test updated; runtime execution pending |
| IDOR | Existing ownership checks retained; regression coverage remains required |
| Client secrets | Existing server-only boundaries retained; bundle scan pending |
| Price tampering | Existing server-side quote and catalog pricing retained |
| Quantity tampering | Existing integer, stock and range validation retained |
| Fake payment/webhook state | Customer status endpoint made read-only; verified delivery processor remains authoritative |
| Coupon abuse | Not applicable: no coupon redemption feature exists |
| Mass assignment | Existing input whitelists retained |
| Brute force / OTP | Per-email plus optional trusted-proxy IP throttling; no OTP flow exists |
| AI prompt injection | Not applicable: no AI tool-execution feature exists |
| XSS | Existing escaping/textContent protections retained; full sink scan pending |
| File upload / approval identity | HMAC-signed actor/action assertion and no-self-approval check added |
| Exposed files | Source allowlists retained; live HTTP and built-artifact checks pending |
| SQL injection / RLS | Parameterized SQL retained; service-gated RLS migration added; DB-role verification pending |

## Verification still required

The GitHub connector can write source but does not provide a local checkout or runtime. Run the root test suite, storefront tests/build, payment integration, PostgreSQL integration and Payload media integration on disposable services. Verify the actual proxy hop count and both services' shared identity secret before any deployment. Perform a built-asset secret scan and live HTTP checks for dotfiles, backups, source maps and private admin routes. Hosted CI remains skipped in accordance with repository instructions.
