CREATE TABLE IF NOT EXISTS sandbox_payments (
 id uuid PRIMARY KEY,
 customer_id text NOT NULL,
 amount integer NOT NULL CHECK(amount BETWEEN 50 AND 99999999),
 expires_at timestamptz NOT NULL,
 provider text CHECK(provider IN ('stripe','paypal')),
 remote_id text,
 capture_id text,
 state text NOT NULL DEFAULT 'quoted' CHECK(state IN ('quoted','pending','paid','refunding','refunded')),
 refund_id text,
 refund_started timestamptz,
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(provider,remote_id),
 UNIQUE(provider,capture_id),
 UNIQUE(provider,refund_id)
);
CREATE TABLE IF NOT EXISTS sandbox_payment_events (
 id bigserial PRIMARY KEY,
 payment_id uuid REFERENCES sandbox_payments(id) NOT NULL,
 kind text NOT NULL,
 delivery text UNIQUE,
 created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sandbox_payments_recent ON sandbox_payments(updated_at DESC,id) WHERE provider IS NOT NULL;
CREATE INDEX IF NOT EXISTS sandbox_payment_history ON sandbox_payment_events(payment_id,id DESC);
