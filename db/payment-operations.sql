CREATE TABLE IF NOT EXISTS sandbox_payment_accounts (
 order_id text PRIMARY KEY,
 captured_cents bigint NOT NULL DEFAULT 0 CHECK (captured_cents >= 0),
 refunded_cents bigint NOT NULL DEFAULT 0 CHECK (refunded_cents >= 0 AND refunded_cents <= captured_cents)
);
CREATE TABLE IF NOT EXISTS sandbox_payment_operations (
 operation_key text PRIMARY KEY,
 fingerprint text NOT NULL,
 order_id text NOT NULL REFERENCES sandbox_payment_accounts(order_id),
 operation text NOT NULL CHECK (operation IN ('capture','refund')),
 amount_cents bigint NOT NULL CHECK (amount_cents > 0),
 result jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
