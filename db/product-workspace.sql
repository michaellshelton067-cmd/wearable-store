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
CREATE TABLE IF NOT EXISTS wearable_draft.product_route (
  path text PRIMARY KEY,
  product_id text NOT NULL REFERENCES wearable_draft.product_identity,
  locale text NOT NULL,
  current boolean NOT NULL,
  revision integer NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS one_product_route ON wearable_draft.product_route(product_id,locale) WHERE current;
CREATE TABLE IF NOT EXISTS wearable_draft.product_route_event (
  operation uuid NOT NULL,
  product_id text NOT NULL REFERENCES wearable_draft.product_identity,
  locale text NOT NULL,
  revision integer NOT NULL,
  previous text,
  path text NOT NULL,
  actor text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(operation,locale)
);
CREATE TABLE IF NOT EXISTS wearable_draft.product_batch (
  operation uuid PRIMARY KEY,
  actor text NOT NULL,
  digest text NOT NULL,
  result jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS wearable_draft.product_release (
  id text NOT NULL REFERENCES wearable_draft.product_identity,
  revision integer NOT NULL,
  operation uuid UNIQUE NOT NULL,
  submitted_by text NOT NULL,
  approved_by text,
  reason text NOT NULL,
  evidence jsonb NOT NULL,
  snapshot jsonb,
  state text NOT NULL CHECK(state IN ('review','scheduled','retry','active','superseded','withdrawn')),
  due timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0,
  fault text,
  activated_at timestamptz,
  PRIMARY KEY(id, revision)
);
CREATE UNIQUE INDEX IF NOT EXISTS single_active_product ON wearable_draft.product_release(id) WHERE state='active';
CREATE TABLE IF NOT EXISTS wearable_draft.product_checks (
  id text NOT NULL REFERENCES wearable_draft.product_identity,
  revision integer NOT NULL,
  checks jsonb NOT NULL,
  checked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id,revision)
);
CREATE TABLE IF NOT EXISTS wearable_draft.editorial_exception (
  id text NOT NULL,
  revision integer NOT NULL,
  locale text NOT NULL,
  field text NOT NULL,
  reason text NOT NULL,
  actor text NOT NULL,
  operation uuid PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(id,revision) REFERENCES wearable_draft.product_checks
);
CREATE TABLE IF NOT EXISTS wearable_draft.product_inspection (
  id text NOT NULL,
  revision integer NOT NULL,
  results jsonb NOT NULL,
  checked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(id,revision),
  FOREIGN KEY(id,revision) REFERENCES wearable_draft.product_release(id,revision)
);
CREATE TABLE IF NOT EXISTS wearable_draft.product_presets (
  actor text NOT NULL,
  name text NOT NULL,
  kind text NOT NULL CHECK(kind IN ('template','view')),
  version integer NOT NULL,
  settings jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(actor,kind,name,version)
);
ALTER TABLE wearable_draft.product_checks ADD COLUMN IF NOT EXISTS summary jsonb;
CREATE TABLE IF NOT EXISTS wearable_draft.product_adjustment (
  operation uuid PRIMARY KEY,
  id text NOT NULL REFERENCES wearable_draft.product_identity,
  actor text NOT NULL,
  request jsonb NOT NULL,
  state text NOT NULL CHECK(state IN ('pending','checking','confirmed','conflict')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS wearable_draft.product_edit_request (
  operation uuid PRIMARY KEY,
  actor text NOT NULL,
  product_id text NOT NULL REFERENCES wearable_draft.product_identity,
  request jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS wearable_draft.product_search_observation (
  id text PRIMARY KEY REFERENCES wearable_draft.product_identity,
  mapping text NOT NULL,
  checked_at timestamptz NOT NULL DEFAULT now(),
  search jsonb,
  indexing text
);

CREATE TABLE IF NOT EXISTS wearable_draft.category_event (
  operation uuid PRIMARY KEY,
  name text NOT NULL,
  revision integer NOT NULL,
  archived boolean NOT NULL,
  actor text NOT NULL,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(name,revision)
);

CREATE TABLE IF NOT EXISTS wearable_draft.product_route_failure (
  route text NOT NULL,
  status smallint NOT NULL CHECK(status IN (404,410)),
  hits bigint NOT NULL DEFAULT 1,
  last_seen timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(route,status)
);
