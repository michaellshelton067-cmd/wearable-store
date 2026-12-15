CREATE TABLE IF NOT EXISTS wearable_draft.product_proposal (
  id text PRIMARY KEY REFERENCES wearable_draft.product_identity(product_id),
  revision integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'draft',
  fields jsonb NOT NULL DEFAULT '{}',
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS wearable_draft.product_history (
  operation uuid PRIMARY KEY,
  id text NOT NULL REFERENCES wearable_draft.product_proposal,
  revision integer NOT NULL,
  actor text NOT NULL,
  reason text NOT NULL,
  before_state jsonb NOT NULL,
  after_state jsonb NOT NULL,
  changed text[] NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id,revision)
);
CREATE TABLE IF NOT EXISTS wearable_draft.product_creation (
  operation uuid PRIMARY KEY,
  actor text NOT NULL,
  request jsonb NOT NULL,
  product_id text REFERENCES wearable_draft.product_identity,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS wearable_draft.variant_proposal_key (
  variant_id text PRIMARY KEY REFERENCES wearable_draft.variant_identity,
  proposed_sku text UNIQUE NOT NULL,
  gtin text UNIQUE
);
CREATE TABLE IF NOT EXISTS wearable_draft.stock_observation (
  seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id text NOT NULL REFERENCES wearable_draft.product_identity,
  observed_at timestamptz NOT NULL DEFAULT now(),
  snapshot jsonb NOT NULL
);
CREATE INDEX IF NOT EXISTS product_stock_history ON wearable_draft.stock_observation(product_id,seq DESC);
