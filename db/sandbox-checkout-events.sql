CREATE TABLE IF NOT EXISTS sandbox_checkout_orders (
 order_id text PRIMARY KEY,
 payment_intent_id text UNIQUE NOT NULL,
 amount_cents bigint NOT NULL CHECK(amount_cents > 0),
 status text NOT NULL DEFAULT 'awaiting_payment' CHECK(status IN ('awaiting_payment','paid')),
 paid_at timestamptz
);
CREATE TABLE IF NOT EXISTS sandbox_webhook_inbox (
 event_id text PRIMARY KEY,
 event_type text NOT NULL,
 received_at timestamptz NOT NULL DEFAULT now()
);
