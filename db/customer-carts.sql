-- Only the disposable customer-auth migration installs this table.
CREATE TABLE IF NOT EXISTS sandbox_customer_carts (
  customer_id text PRIMARY KEY,
  cart_id text UNIQUE,
  revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0),
  pending text CHECK (pending = 'creating' OR pending ~ '^[a-f0-9]{64}$'),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((cart_id IS NULL AND pending IS NOT DISTINCT FROM 'creating')
     OR (cart_id IS NOT NULL AND pending IS DISTINCT FROM 'creating'))
);
