# Payment Management Module

## Operating contract

Payments take priority over the paused V71–V100 admin work. Follow PAY-01 through PAY-15 in order. Deliver each operation through persistent storage, a service, authenticated API, admin UI, applicable storefront behavior, negative tests and redacted evidence. External acceptance requires actual sandbox observations. Fixtures establish local behavior only.

Use the existing custom admin, Next.js server routes, Medusa native workflows, PostgreSQL transactions and Redis workers. Medusa owns carts, order identity, totals, reservations and fulfillment. Persist a stable commerce reference and currency before initiating payment. Correlate attempts, provider IDs and Medusa workflow IDs. Use an idempotent transition and durable outbox for cross-system work. Reconcile uncertain outcomes before another mutation. A redirect, submission or unsigned callback cannot authorize fulfillment. Keep financial and fulfillment states independent.

Use reviewed, built-in gateway adapters with declared capabilities for configuration, verification, initiation, lookup, authorization, capture, void, refund, webhook verification and reconciliation. Expose only supported operations. Customers choose the gateway. Merchants control availability and presentation order. Provider-native account, device, currency and method eligibility always applies. No automatic substitution on failure.

## Delivery contracts

1. **PAY-01 Gateway management.** Independent Stripe and PayPal setup pages, guided configuration, explicit enable and disable, ordering, account checks, credential rotation, encrypted environment-separated secrets, versioned settings, conflict checks and safe rollback. Restoring display settings must never resurrect revoked secrets or silently activate live processing. Routine changes belong in admin. Keep live configuration isolated and unavailable without approval.
2. **PAY-02 Methods.** Configure credit and debit cards, Apple Pay, Google Pay, Link, eligible installments and alternatives, PayPal and eligible Pay Later, bank transfer, cash on delivery and checks. Support safe icons, plain-text titles, descriptions, instructions and express checkout controls. Manual methods stay unpaid pending verified collection.
3. **PAY-03 Transactions.** Filter, search and paginate attempts. Dedicated detail pages show linked orders, gateway references, separate statuses, authorizations, captures, voids, manual verification, event chronology and sanitized request and response diagnostics. Restrict and audit CSV downloads.
4. **PAY-04 Refunds.** Reserve remaining refundable amounts atomically across concurrent partial and full requests. Support line items and custom amounts, original tender, store credit and recorded manual returns. Record reasons, approvals, per-staff limits, credit notes and explicit restocking choices. Keep uncertain refunds reserved. Do not change stock implicitly.
5. **PAY-05 Commerce.** Bind attempts to native Medusa authorization, capture, cancellation and refund workflows. Recheck asynchronous outcomes manually or via verified events. Prevent duplicate orders, captures and inventory reservations. A payment submission alone never starts fulfillment.
6. **PAY-06 Webhooks.** Configure destinations and signing material per environment. Preserve the bounded original body for signature verification, check timestamp freshness and provider identity, durably deduplicate, log delivery outcomes, retry with limits and isolate dead letters. Require authorized, audited replay. Reconcile delayed events against provider state.
7. **PAY-07 Recovery.** Track failed and abandoned attempts, unpaid orders and expiring authorizations. Issue scoped expiring retry links with safe reminders, expiration and cancellation.
8. **PAY-08 Links.** Bind secure single-use links to existing orders or drafts, customer, amount, currency and expiry. Monitor attempts and synchronize verified results exactly once. Never store plaintext bearer links.
9. **PAY-09 Disputes.** Track chargebacks, exposure, evidence deadlines, alerts, restricted provider attachment references, supported submissions and outcomes. Keep evidence files at the provider.
10. **PAY-10 Settlements.** Reconcile payouts, fees and gross and net amounts to orders and transactions by currency. Queue missing, duplicate and mismatched entries. Provide standardized accounting ledger exports. Record provenance and separate staff statements from provider-verified data. Never initiate a transfer.
11. **PAY-11 Essential health.** Show measured provider checks and latency, credential and webhook evidence, unresolved attempts, order synchronization failures, settlement discrepancies and expiring authorizations. Explain corrective actions and distinguish unknown from zero. Reuse existing service checks.
12. **PAY-12 Transactional notifications.** Use existing PostgreSQL events and private account and admin screens. Provide fixed, deduplicated notices for actionable payment changes, failures, refunds, dispute deadlines and reconciliation problems. Track acknowledgement. No campaign management, SMS integration, advanced template builder or paid delivery service.
13. **PAY-13 Security.** Apply least privilege throughout. Separate configuration, capture, refund, export and dispute permissions. Require step-up checks for sensitive operations and configurable admin IP controls. Use restricted encrypted secrets, masking, retention limits and append-only staff-attributed audit events. Use hosted fields and tokenization. Never collect or persist PAN or CVV. Exclude secrets and sensitive payloads from logs, fixtures, audit snapshots and browser responses.
14. **PAY-14 Lightweight reporting.** Query actual payment, refund, dispute and settlement records. Define denominators and time windows for success, failure, gateway usage, refunds, disputes and recovery. Separate gateway, currency and status. Distinguish unknown fees from zero. No separate analytics engine.
15. **PAY-15 Acceptance.** Require both sandbox lifecycles through Medusa orders, authorization, capture, void and refund. Exercise concurrency, duplicates, replay, reordering, outages, timeouts, permissions, security, responsive admin and checkout, migration, recovery, regression and accessibility. Retain redacted evidence and separate local, external sandbox and hosted conclusions. Include an interrupted worker, competing approvals, locked refund limits, replay, duplicate ledger rows, retention and restricted admin browser tests.

## Navigation

Payments contains Overview, Transactions, Payment links, Refunds, Disputes, Payouts, Reconciliation, Payment recovery, Reports and Health center.

Settings → Payments contains Installed gateways, Payment methods, Transaction settings, Fees and surcharges, Webhooks, Notifications, Security and permissions, Configuration history and Developer logs. Expose working destinations only.

## Boundaries

No conditional payment rules engine or builder, automatic routing, failover, AI or cost-based selection, custom fraud scoring, proprietary card vault, cryptocurrency, arbitrary executable plugins, full accounting software, SAP, Tally, QuickBooks or Xero integrations. Fees and surcharges default off and require applicable legal and network review before activation.

Preserve private infrastructure. No new cost, public deployment, DNS changes, live payments or merge to main. Keep PR 32 open. Audit public repository secrets, permissions and client assets before any hosted CI restart. Only free standard runners are eligible after clearance.
