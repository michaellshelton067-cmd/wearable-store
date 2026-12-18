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

ALTER TABLE sandbox_payments ADD COLUMN IF NOT EXISTS refunded_minor integer NOT NULL DEFAULT 0
 CHECK(refunded_minor BETWEEN 0 AND amount);
ALTER TABLE sandbox_payments ADD COLUMN IF NOT EXISTS refund_hold uuid;
CREATE TABLE IF NOT EXISTS sandbox_refund_requests (
 id uuid PRIMARY KEY,
 payment_id uuid NOT NULL REFERENCES sandbox_payments(id),
 amount integer NOT NULL CHECK(amount>0),
 reason text NOT NULL,
 requester text NOT NULL,
 reviewer text,
 status text NOT NULL CHECK(status IN ('requested','processing','rejected','completed')),
 provider_ref text UNIQUE,
 started_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sandbox_refund_payment ON sandbox_refund_requests(payment_id,created_at DESC);
CREATE TABLE IF NOT EXISTS sandbox_refund_audit (
 id bigserial PRIMARY KEY,
 refund_id uuid NOT NULL REFERENCES sandbox_refund_requests(id),
 actor text NOT NULL,
 action text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE sandbox_payments ADD COLUMN IF NOT EXISTS medusa_order_id text;
ALTER TABLE sandbox_payments ADD COLUMN IF NOT EXISTS order_number bigint;
ALTER TABLE sandbox_payments ADD COLUMN IF NOT EXISTS synced_at timestamptz;
ALTER TABLE sandbox_payments ADD COLUMN IF NOT EXISTS recheck_at timestamptz;
CREATE INDEX IF NOT EXISTS sandbox_capture_backlog ON sandbox_payments(recheck_at NULLS FIRST,updated_at,id)
 WHERE medusa_order_id IS NOT NULL AND synced_at IS NULL AND state IN ('pending','paid');
ALTER TABLE sandbox_payments ADD COLUMN IF NOT EXISTS currency text NOT NULL DEFAULT 'usd' CHECK(currency='usd');
CREATE UNIQUE INDEX IF NOT EXISTS sandbox_single_order_attempt ON sandbox_payments(medusa_order_id) WHERE medusa_order_id IS NOT NULL;

ALTER TABLE sandbox_payments ADD COLUMN IF NOT EXISTS manual_capture boolean NOT NULL DEFAULT false;
ALTER TABLE sandbox_payments ADD COLUMN IF NOT EXISTS authorized_at timestamptz;
ALTER TABLE sandbox_payments ADD COLUMN IF NOT EXISTS voided_at timestamptz;
ALTER TABLE sandbox_payments ADD COLUMN IF NOT EXISTS command text CHECK(command IN ('capture','void'));
ALTER TABLE sandbox_payments ADD COLUMN IF NOT EXISTS command_at timestamptz;
ALTER TABLE sandbox_payments ADD COLUMN IF NOT EXISTS native_refunded integer NOT NULL DEFAULT 0
 CHECK(native_refunded BETWEEN 0 AND amount);
DO $migration$
BEGIN
 IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid='sandbox_payments'::regclass
   AND conname='sandbox_payments_state_check' AND pg_get_constraintdef(oid) LIKE '%authorized%') THEN
  ALTER TABLE sandbox_payments DROP CONSTRAINT IF EXISTS sandbox_payments_state_check;
  ALTER TABLE sandbox_payments ADD CONSTRAINT sandbox_payments_state_check
   CHECK(state IN ('quoted','pending','authorized','canceled','paid','refunding','refunded'));
 END IF;
END $migration$;
CREATE INDEX IF NOT EXISTS sandbox_order_rechecks ON sandbox_payments(recheck_at NULLS FIRST,updated_at,id)
 WHERE medusa_order_id IS NOT NULL AND remote_id IS NOT NULL AND refund_hold IS NULL;

-- Keep the separate checkout simulator's event_id inbox intact.
DO $migration$
BEGIN
 IF to_regclass('sandbox_provider_deliveries') IS NULL AND EXISTS (
   SELECT FROM pg_attribute WHERE attrelid=to_regclass('sandbox_webhook_inbox')
    AND attname='payment_id' AND NOT attisdropped
 ) THEN
  ALTER TABLE sandbox_webhook_inbox RENAME TO sandbox_provider_deliveries;
 END IF;
END $migration$;
CREATE TABLE IF NOT EXISTS sandbox_provider_deliveries (
 id bigserial PRIMARY KEY,
 payment_id uuid NOT NULL REFERENCES sandbox_payments(id),
 delivery text UNIQUE NOT NULL,
 body_hash text NOT NULL,
 status text NOT NULL DEFAULT 'ready' CHECK(status IN ('ready','processing','retry','dead','processed')),
 attempts integer NOT NULL DEFAULT 0,
 retry_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS webhook_payment_lookup ON sandbox_provider_deliveries(payment_id,id);

ALTER TABLE sandbox_payments ADD COLUMN IF NOT EXISTS recovery_status text
 CHECK(recovery_status IN ('declined','incomplete','processing','awaiting_approval'));
ALTER TABLE sandbox_payments ADD COLUMN IF NOT EXISTS authorization_expires_at timestamptz;
ALTER TABLE sandbox_payments ADD COLUMN IF NOT EXISTS access_hash text;
ALTER TABLE sandbox_payments ADD COLUMN IF NOT EXISTS access_until timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS sandbox_access_digest ON sandbox_payments(access_hash) WHERE access_hash IS NOT NULL;

ALTER TABLE sandbox_payments ADD COLUMN IF NOT EXISTS captured_lines jsonb NOT NULL DEFAULT '[]';
ALTER TABLE sandbox_refund_requests ADD COLUMN IF NOT EXISTS line_id text;
CREATE TABLE IF NOT EXISTS sandbox_credit_notes (
 id uuid PRIMARY KEY, payment_id uuid NOT NULL REFERENCES sandbox_payments(id),
 amount integer NOT NULL CHECK(amount>0), cumulative integer NOT NULL CHECK(cumulative>=amount),
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(payment_id,cumulative)
);
