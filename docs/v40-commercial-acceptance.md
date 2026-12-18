# V40 commercial acceptance

All tests use disposable data and no live payment or shipment.

| Gate | Required evidence |
|---|---|
| Shipping | Eligible destination, explicit rate, invalid destination rejection, split shipment, tracking and delivery |
| Tax | Configured jurisdiction, deterministic rounding, exempt and taxable fixtures, address changes recalculate totals |
| Refund | Captured sandbox payment, partial and full refund, duplicate rejection, over-refund rejection, ledger reconciliation |
| Checkout | Server-authoritative totals, inventory reservation, idempotency, payment failure recovery |

Existing Medusa fulfillment fixture covers split shipment, inventory deduction, cancellation guard and delivery. Tax and refund provider integration are not yet verified. Never substitute a zero tax or shipping estimate for a confirmed commercial total. Keep checkout disabled until all gates pass and release is approved.
