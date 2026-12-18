CREATE TABLE IF NOT EXISTS wearable_draft.product_identity (
  product_id text PRIMARY KEY,
  legacy_key text NOT NULL UNIQUE,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0)
);
CREATE TABLE IF NOT EXISTS wearable_draft.variant_identity (
  variant_id text PRIMARY KEY,
  product_id text NOT NULL REFERENCES wearable_draft.product_identity,
  sku text UNIQUE NOT NULL,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0)
);
CREATE TABLE IF NOT EXISTS wearable_draft.editorial_identity (
  product_id text NOT NULL REFERENCES wearable_draft.product_identity,
  locale text NOT NULL,
  document_id text NOT NULL UNIQUE,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  PRIMARY KEY (product_id,locale)
);
