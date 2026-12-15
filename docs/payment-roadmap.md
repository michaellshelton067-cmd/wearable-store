# Payment roadmap and gap matrix

Baseline 891f098. [Requirements](PAYMENT_MODULE_SPEC.md) supersede the general admin sequence. A partial row is not acceptance. Proceed in order and keep existing sandbox behavior intact.

| Phase | Existing evidence | Remaining work |
|---|---|---|
| PAY-01 | Admin AES-GCM vault, Stripe account and PayPal app checks, masked rotation, role history | Managed sandbox path implemented locally below. External verification pending. No live credential storage or activation |
| PAY-02 | Stripe hosted Payment Element, Express Checkout and automatic methods, PayPal redirect | Display order, title, description and express control added. Manual instructions and built-in icons available on existing eligible orders. Independent manual receipt approval added. External eligibility and actual collection evidence pending |
| PAY-03 | Search, 25-row pages, gateway and status filters, full event details, redacted operations, editor recheck and gated page CSV | Capture and void remain guarded local operator commands. External lifecycle evidence pending |
| PAY-04 | Full and custom partial sandbox refunds, approval holds, staff limits and reason codes | Captured line limits and sandbox credit records added. Store credit, alternate returns, physical restocking and provider evidence pending |
| PAY-05 | Owned USD orders, Stripe card holds, capture and void commands, native Medusa authorization, capture, cancellation, refunds, restart and replay checks | External sandbox lifecycle verification and private callback acceptance. PayPal checkout retains immediate capture |
| PAY-06 | Stripe raw signature and freshness, PayPal verification API, delivery uniqueness and state lookup | Private endpoint registration and real signed sandbox delivery. Local retry and replay evidence below |
| PAY-07 | Owned unpaid order reminders, verified retry classification, hold deadlines, expiring links and revocation | Provider sandbox failure and expiration evidence |
| PAY-08 | Single-use private links for existing owned Medusa orders, transaction timeline and replay-safe settlement | External sandbox settlement remains unverified. Draft issuance is outside this existing-order flow |
| PAY-09 | Case verification, deadlines, restricted Stripe receipt submission and outcomes | Real provider verification and PayPal evidence handoff |
| PAY-10 | Stripe automatic payout reader, PayPal statement import, signed entries, exception queue and ledger export | Actual sandbox payout comparison and unmatched statement investigation |
| PAY-11 | On-demand credential probes, current revision latency, delivery and operational queues | Live sandbox observation with private credentials |
| PAY-12 | Fixed private notices and per-staff acknowledgement | In-app only. No campaigns, SMS or template editor |
| PAY-13 | Named staff grants, step-up credentials, trusted socket IP checks, immutable audit and retention | Private provisioning and independent factor acceptance |
| PAY-14 | Rolling attempt cohorts, gateway and state filters, currency-separated totals and payout fees | External settlement evidence |
| PAY-15 | Local browser fixtures, PostgreSQL concurrency, native commerce and recovery tests | Private provider lifecycles and hosted clearance remain external gates |

## Acceptance gates

External provider acceptance is blocked without authorized sandbox credentials and private callback testing. Keep the storefront private. Provider simulations do not establish merchant eligibility, settlement or order synchronization. Continue local work independently.

CI remains paused. At baseline no push or PR runs were reported. Three workflows request contents write access. Review preserve-medusa-v27.yml, preserve-provider-artifacts.yml and synchronize-security-lockfiles.yml before any restart. Audit history and current tracked files for secrets and verify rights to client-specific assets. Keep pushes marked to skip Actions.

## PAY-01 local configuration

The admin and checkout must use the same private PostgreSQL database for managed operation. Apply the draft schema and disposable customer migration first. Grant checkout only read access to wearable_draft.gateway_runtime and wearable_draft.gateway_revisions in that schema. Do not grant access to the admin vault or CRM tables. The checkout still needs its existing customer and payment permissions.

Set PAYMENT_SETTINGS_SOURCE=admin on admin, storefront and operator processes together. Set PAYMENT_SANDBOX_RUNTIME_KEY to an independent random 32-byte key encoded as 64 hex characters in those services. Keep PAYMENT_VAULT_KEY exclusively on admin. Never commit either key. The existing private checkout and authentication flags still apply. Stripe Tax and Shippo rate settings remain independent. No live mode exists. The default environment mode preserves earlier installations and does not use dashboard changes for checkout. Never switch credential sources while payments are in flight.

Open /admin/settings/payments and use /admin/settings/payments/stripe or /admin/settings/payments/paypal. Use Connect or Rotate to provide all test credentials. Reverify existing connections before use. Stripe needs its test publishable key, test secret, signing secret and account charges capability. PayPal needs its sandbox client ID, secret and webhook ID. PayPal OAuth verifies app access only. A stored signing configuration does not establish actual callback delivery. Keep unavailable providers disabled.

Enabling and ordering controls the choices presented on the next quote. Disabling blocks new starts even for previously issued quotes. The stored connection remains available for verification and refunds. Disconnect is blocked when pending, paid or refunding records depend on the provider. Rollback creates a new revision and cannot cross a credential change. Snapshots contain presentation and availability only, plus credential revision numbers. Secrets are encrypted separately for admin and server runtime, never returned by the admin APIs. A customer receives only the provider-scoped client confirmation data required by the existing SDK.

Local regression requires Node 22, a disposable GATEWAY_TEST_URL on 127.0.0.1 with database wearable_gateway_ci, and installed browser dependencies. Run node --test tests/gateway-config.integration.mjs and node storefront/scripts/gateway-admin-browser.mjs. These tests use synthetic credentials with locally substituted provider verification. They do not contact merchant accounts.

## Public repository review

A limited pattern scan of the tracked tree and locally reachable git history found no matches for long Stripe live keys, common GitHub tokens, private key headers or AWS access key IDs. This does not clear other secret formats, artifacts, remote refs or logs. Fourteen baseline files contained the client name or matching text, including concept pages, metadata, tests, fixtures and a dependency lock. No tracked common raster or video files were found in the initial extension check. Client rights and embedded content still require review. All workflow runner declarations inspected use ubuntu-latest. Three preservation or synchronization workflows can write and push branch contents. Some actions use a moving major tag. Hosted CI remains off.

## PAY-02 manual preferences

PAY-01 implementation 27d3b25 passed local database, gateway admin and checkout browser checks with simulated provider accounts. No external account acceptance. The connected Medusa suite covered native commerce separately. Priority and spec commit 498428e.

With admin-managed settings enabled, the Installed gateways page offers bank transfer, cash on delivery and checks. Each defaults off. Configure synthetic titles, descriptions, built-in icons and plain-text instructions. Never enter real banking data. Versions preserve the instructions for prior selections. Restoring an earlier configuration creates a new revision.

The private /orders page offers enabled choices only for an owned Medusa order that is pending, not paid and not fulfilled. The API rereads the authenticated Medusa order before saving. A single immutable choice per order prevents simultaneous conflicting selections. This records an unpaid preference only. It does not grant credit, collect cash, replace a Medusa payment session, reserve inventory or authorize shipment. The separate operator receipt and native payment synchronization work remains open.

On the shared disposable database, checkout needs read access to wearable_draft.manual_method_versions and select and insert on wearable_draft.manual_choices. Use the same sandbox and customer gates as PAY-01. Run node --test tests/manual-methods.integration.mjs with GATEWAY_TEST_URL and the browser check above. The connected rehearsal uses scripts/verify-manual-orders.mjs with the existing local connected-suite variables, migrated disposable customer database and built storefront and Medusa. It restores the prior method configuration after the test.

## PAY-03 transaction review

PAY-02 cc4effb passed connected unpaid Medusa order selection, customer isolation and replay. Search at /admin/payments/transactions supports partial internal IDs, exact gateway references for editors only, state and provider. Each ID opens a dedicated URL with its event timeline. Managed editors can request provider status verification. No fulfillment is inferred. Existing checkout attempts lack Medusa order binding. Manual preferences are listed separately from actual transactions.

PAYMENT_EXPORT_ENABLED defaults off. An editor can explicitly confirm a CSV of the current page. A changed page digest rejects the export. Export logs record count and role. Verification diagnostics record attempt and outcome without raw requests, tokens or customer data. Staff-level identity, separate step-up permissions, broader lifecycle logs and native authorization and void actions remain open.

## PAY-04 original-method refunds

PAY-03 7b70785 passed 109 root and 25 storefront tests, four payment integrations and Edge search, details and export checks. The managed admin refund workflow requires db/provider-payments.sql on the same disposable database and PAYMENT_REFUND_STAFF in the admin environment. This is off by default. Provision separate random 32-byte credentials per authorized person. Configure a JSON array with unique staff id, digest (lowercase SHA-256 hex over the literal 64-character lowercase hex credential), permission (request or review) and positive per-operation limit in USD cents. Never commit tokens or hashes. Both roles are required. Do not give the same individual both roles.

Request a full remaining balance or a partial amount with a reason from a paid transaction. Only one request can hold a payment at a time. A separate reviewer approves or rejects it within their limit. Rejection releases unsubmitted holds. A provider timeout retains the hold. Retry with the same reviewer and operation identity. Unknown references stop retrying after 30 minutes. Pending refunds with references use provider lookup. Investigate unresolved outcomes at the provider before manual intervention. No automated restocking. Disable direct legacy operator access when using admin approvals.

Database tests use synthetic fixtures. Run the gateway, manual, transaction and refund integration files sequentially with --test-concurrency=1 because the fixtures rotate disposable keys. Rerun the gateway browser check to exercise request and rejection without provider contact. External settlement has not been demonstrated. Role-specific credentials are supplemental checks, not a complete staff identity or MFA system.

## PAY-05 local capture recovery

ORDER_PAYMENT_SANDBOX_ENABLED=true also requires managed sandbox checkout and customer authentication. Run sync-sandbox-capture.ts via Medusa exec with SANDBOX_PAYMENT_ID in the disposable local stack only. Recheck the provider capture before applying it. After an uncertain acknowledgement retry the same payment ID. A conflicting native capture requires investigation. No fulfillment is triggered.

For a manual batch, apply db/provider-payments.sql to the disposable catalog first. Leave SANDBOX_PAYMENT_ID unset and set SANDBOX_RECHECK_ORDERS=true for one invocation of the same script. Keep the existing local stack guards and managed checkout settings. No scheduler is installed.

Each run checks up to ten unlocked linked attempts with remote references and no refund hold. It revisits paid attempts to detect refunds and includes pending, authorized and unrecorded terminal outcomes. Expired checkout quotes can still settle. The batch never asks a provider to capture funds. A pending outcome stays unpaid. A confirmed payment must pass a fresh capture check before the native write. Counts distinguish pending, synchronized, duplicate and review outcomes. Inspect the transaction timeline for medusa.recheck_review and verify the provider and native records before intervening. A five-minute delay between batch claims allows recovery after interruption. Single-ID recovery remains available.

### Authorization, void and refunds

Apply db/provider-payments.sql before upgrading the checkout, admin and local operator together. Leave ORDER_STRIPE_MANUAL_CAPTURE unset for normal checkout. Setting it to true on managed checkout pins newly selected linked Stripe attempts to card-only manual capture. It never changes existing attempts or PayPal. A successful authorization places a hold only. Synchronize the payment ID once to record the authorization in Medusa.

For a verified Stripe hold, set SANDBOX_AUTH_ACTION to capture or void for one single-ID invocation. Remove the variable before doing read-only provider checks. The command persists the operator choice before provider I/O, rejects the opposite choice and uses a stable provider key. A timeout requires a status check. Only retry the same command if still authorized, within 30 minutes of the first request. After that, compare the records and investigate unresolved funds directly in the sandbox. A payment void cancels its native payment collection. It does not cancel the order or release stock.

For refunds use the PAY-04 request and separate review workflow. A linked payment must have a synchronized capture and no unrecorded refund. After provider completion synchronize again before requesting another refund. Reconciliation uses the verified cumulative amount and a native refund key per cumulative balance. Medusa manages the order credit and payment transactions. It never restocks implicitly. If an external PayPal partial refund has no verifiable amount, check the provider records and keep the order under review. Do not infer an amount from a status.

For provider.verify_before_retry inspect provider state, currency, amount and capture identity. For medusa.compare_receipt_before_retry compare order ownership, order total plus prior credits, collection and receipt marker. Do not clear a hold or create another order to resolve a mismatch. Only synthetic provider evidence has been used locally.

## PAY-06 verified webhook recovery

Apply db/provider-payments.sql before the admin and checkout update. Use the gateway setup page for the private callback path and matching sandbox signing material. Do not publish a service for this test. The existing 1 MiB body limit and Stripe signature check apply before matching. PayPal requires a transmission time within five minutes and successful sandbox verification. Invalid signatures cannot create work.

Verified, matched deliveries retain a body digest and payment reference. No raw payload or signature is retained. A conflicting digest or payment under the same provider event ID is rejected. Retries re-read provider status. A provider outage returns a retryable response with backoff. Three failed delivery attempts isolate the event. A two-minute lease permits recovery of an interrupted worker. Retry depends on provider redelivery or explicit editor replay. There is no hosted worker.

In transaction detail, inspect the delivery status and attempt count. Resolve the connection, refund hold or conflicting provider record first. Editors can replay a verified delivery against its original payment. A replay records the role and outcome and cannot initiate a capture. Check the payment timeline, then run the PAY-05 sync for linked orders. Reader access does not allow replay.

## PAY-07 private retry access

Apply db/provider-payments.sql again when upgrading from b794e82. The migration separates verified provider deliveries from the independent checkout simulator's inbox. It preserves existing provider records and leaves simulator events intact. Delivery leases and backoff use the database clock.

Recovery uses the authenticated orders page in managed order mode. Incomplete or expired unpaid checkouts show an in-account reminder. No external reminders are sent. An expired checkout may still settle. Verify status before treating it as abandoned. The admin timeline shows normalized decline, processing and approval states. Where available it also shows the provider's card capture deadline. A missing deadline requires a provider check.

Create a short-lived link for an existing attempt or revoke it from the order. The same account must sign in and explicitly resume. The ten-minute link rotates on reissue. Only its digest is stored. Redemption gives the same attempt another five minutes. A selected provider must still be enabled and report a retryable state. Processing, authorized, captured, canceled, mismatched, manual or foreign orders cannot start a new payment through recovery. Revocation cancels link access only. Use the PAY-05 void procedure to release an authorized Stripe hold.

## PAY-08 private order links

On an eligible owned unpaid order, choose Create private payment link before selecting a gateway. The customer must be signed in to that account when opening the link. The URL fragment carries the random token and the displayed order number. The storefront removes the fragment and waits for explicit confirmation. Only the redemption request sends the token in a header. Keep request header logging disabled or redact X-Payment-Access. Never paste private links into tickets or logs.

The API reloads the native order on issuance and redemption, checks the customer, order ID, display number, USD amount and eligibility, and binds to the existing payment row. One redemption wins the row lock. Reissuing, revoking, choosing a manual method or starting a different checkout path on that quote invalidates the original link. The same payment still needs verified provider settlement and PAY-05 synchronization. No anonymous access, automatic sending or new order creation.

Filter transactions by quoted for links issued before gateway selection. The detail page exposes the deadline and sanitized issuance, rejection, redemption and revocation history. The token and digest are excluded from the transaction response. For connected acceptance run scripts/verify-manual-orders.mjs with VERIFY_LINK_BROWSER=true in the disposable stack with its test browser installed.

## PAY-09 payment disputes

In Payment operations, use the dispute ID to refresh a case against a recorded sandbox capture. Exposure is the disputed amount in minor units. Check overdue and missing deadlines at the provider. Stripe receipt evidence must already exist in the connected sandbox. Only the file reference is retained. Review the receipt in Stripe before preparing and submitting. After uncertainty check the provider, then retry the same reservation within 30 minutes. PayPal submission stays in the sandbox resolution center. Never upload cardholder material to this admin.

## PAY-10 settlements

Use Read payout for a paid automatic Stripe test payout. Only complete paginated responses up to ten pages are imported. For PayPal, supply a sanitized JSON object with provider paypal, reference, currency (lowercase), paidOn (YYYY-MM-DD), amount and entries. Each entry has a distinct entry ID, source capture or refund ID and integer gross, fee and net in minor units. Deduct fees from signed gross. Refunds are negative. Send no personal data. The admin request limit is 16 KiB. Staff statements are not provider verification. Import never moves funds or adds checkout fees. Reconciliation compares each line with capture or completed refund references, order, currency and total. Investigate exceptions at source. Export requires export permission, proof and PAYMENT_EXPORT_ENABLED.

## PAY-11 essential health

Health reads outstanding synchronization, refund, settlement and delivery work. Check stripe or Check paypal makes a sandbox identity request with the existing encrypted runtime configuration. The 24-hour percentage is successful checks divided by recorded probes of the current credential revision. Missing samples stay unknown. A previous webhook is historical evidence only.

## PAY-12 transactional notices

Open Payment notices to review the latest 100 unacknowledged events and deadlines. Acknowledgement is personal and leaves payment state unchanged. Customer reminders stay on owned orders.

## PAY-13 staff controls

Provision PAYMENT_STAFF privately as a JSON array of distinct id, digest, step and grants. Each digest and step is the lowercase SHA-256 hex of a different random 64-character lowercase hex credential. Use separate credentials per person. Keep the base admin login and enter supplemental credentials under Payment operations. Step-up is a separate static credential, not MFA. Private writes require a staff record. Legacy local development retains existing controls when the roster is entirely absent. New operations always require a roster and managed gateways. Optional PAYMENT_ADMIN_IPS is a comma-separated socket address list. Forwarded IP headers are ignored.

Read grants are disputes, finance, health, notices, audit and reports. Sensitive grants are configure, verify, replay, refund, export, evidence, submit, settle and retention. Refund roster IDs must match the acting staff ID and still require independent approval. Local Medusa capture and void use matching grants and PAYMENT_OPERATOR_TOKEN and PAYMENT_OPERATOR_PROOF when the roster is configured. Never log request headers. Apply retention explicitly to remove expired link digests, stale probes and closed evidence references. Financial records and audit events are retained.

## PAY-14 payment reporting

Payment report groups first recorded pending events by UTC date, provider and currency over 1, 7, 30 or 90 rolling days. Current state is a filter. Captured percent includes subsequently refunded captures over started attempts. Declines and disputes are counts of affected attempts. Recovery means a resumed attempt with a capture. Outstanding is pending and authorized value, not a settlement forecast. Legacy rows without start evidence are omitted. Payout fees and net use statement dates and stay separate from attempt totals.

## PAY-15 local acceptance and earlier phase corrections

Run the admin schema initialization and apply the current db/provider-payments.sql to the same disposable catalog before using the payment screens. Run npm run test:payments with GATEWAY_TEST_URL targeting wearable_gateway_ci and PAYMENT_TEST_URL targeting wearable_payments_ci on loopback. After those tests, run storefront/scripts/payment-operations-browser.mjs on the gateway fixture. Use the local connected stack and Medusa exec test-payment-sync-ci.ts for native acceptance.

Manual receipts require receipts for listing, collect for entry and confirm for independent review. Use a unique synthetic test_ reference and the exact USD cents. Keep the reference outside the system. Its digest prevents reuse. Check the receipt ID and order before confirming. To post a verified receipt set SANDBOX_MANUAL_RECEIPT=true and SANDBOX_PAYMENT_ID to the receipt UUID for one guarded local synchronization with a capture operator. Do not set an authorization action. The native order must match the customer, amount and currency. A preference alone is unpaid.

New synchronized captures retain Medusa line IDs and totals. A refund request may allocate a custom amount to one captured line within both the line balance and total balance. Credit records appear after native refund verification. These records are sandbox evidence only. No automatic inventory adjustments, alternate tender reimbursement or spendable store credit. A physical return needs the separate native return and inventory workflow. No verified store credit redemption service is installed. Do not model store credit as a provider refund.

External gates remain merchant identity and eligibility, connected settlement, disputes, private webhook delivery and recovery. Test fixtures cannot establish those outcomes. Hosted acceptance stays disabled.

## Product administration handoff

See [PROD-01 through PROD-20](product-roadmap.md) for the implementation sequence. Keep external payment verification separate from product planning.
