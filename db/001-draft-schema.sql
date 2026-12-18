CREATE SCHEMA IF NOT EXISTS wearable_draft;
CREATE TABLE IF NOT EXISTS wearable_draft.variants (
 sku text PRIMARY KEY, finish text NOT NULL, size integer NOT NULL CHECK (size BETWEEN 6 AND 13),
 reference_price_cents integer NOT NULL CHECK (reference_price_cents > 0),
 gtin text UNIQUE CHECK (gtin IS NULL OR gtin ~ '^([0-9]{8}|[0-9]{12}|[0-9]{13}|[0-9]{14})$'),
 stock_quantity integer CHECK (stock_quantity BETWEEN 0 AND 1000000000),
 retail_price_cents integer CHECK (retail_price_cents BETWEEN 1 AND 1000000000),
 supplier_cost_cents integer CHECK (supplier_cost_cents BETWEEN 0 AND 1000000000),
 source_note text CHECK (char_length(source_note) <= 500),
 revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0),
 updated_at text,
 CHECK ((gtin IS NULL AND stock_quantity IS NULL AND retail_price_cents IS NULL AND supplier_cost_cents IS NULL)
 OR (source_note IS NOT NULL AND length(btrim(source_note)) > 0))
);
CREATE TABLE IF NOT EXISTS wearable_draft.audit (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 sku text NOT NULL REFERENCES wearable_draft.variants(sku),
 old_revision integer NOT NULL, new_revision integer NOT NULL,
 changed_fields text NOT NULL, created_at text NOT NULL,
 CHECK (new_revision = old_revision + 1)
);
CREATE TABLE IF NOT EXISTS wearable_draft.editorial (
 page_id text PRIMARY KEY, title text NOT NULL DEFAULT '' CHECK (char_length(title) <= 120),
 description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 320),
 keyword text NOT NULL DEFAULT '' CHECK (char_length(keyword) <= 120),
 review_note text NOT NULL DEFAULT '' CHECK (char_length(review_note) <= 1000),
 revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0), updated_at text
);
CREATE TABLE IF NOT EXISTS wearable_draft.product_media (
 page_id text NOT NULL REFERENCES wearable_draft.editorial(page_id),
 revision integer NOT NULL CHECK (revision > 0),
 view text NOT NULL CHECK (view IN ('angled','overhead','detail')),
 alt text NOT NULL CHECK (char_length(btrim(alt)) BETWEEN 1 AND 160),
 caption text NOT NULL CHECK (char_length(caption) <= 240),
 created_at text NOT NULL,
 PRIMARY KEY(page_id,revision)
);
CREATE TABLE IF NOT EXISTS wearable_draft.editorial_audit (
 page_id text NOT NULL REFERENCES wearable_draft.editorial(page_id),
 revision integer NOT NULL CHECK (revision > 0),
 changed_fields text NOT NULL,
 created_at text NOT NULL,
 PRIMARY KEY(page_id,revision)
);

CREATE TABLE IF NOT EXISTS wearable_draft.payment_credentials (
 provider text PRIMARY KEY CHECK(provider IN ('stripe','paypal')),
 revision integer NOT NULL CHECK(revision > 0),
 sealed bytea NOT NULL,
 suffix varchar(4) NOT NULL,
 account_id text NOT NULL,
 checked_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS wearable_draft.payment_history (
 id bigserial PRIMARY KEY,
 provider text NOT NULL,
 revision integer NOT NULL,
 action text NOT NULL CHECK(action IN ('connect','rotate','verify','disconnect')),
 actor text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS wearable_draft.customers (
 id uuid PRIMARY KEY,
 name text NOT NULL,
 email text UNIQUE,
 phone text UNIQUE,
 note text NOT NULL DEFAULT '',
 tags text[] NOT NULL DEFAULT '{}',
 revision integer NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS customers_created ON wearable_draft.customers(created_at DESC,id);
CREATE TABLE IF NOT EXISTS wearable_draft.customer_events (
 id bigserial PRIMARY KEY,
 customer_id uuid NOT NULL REFERENCES wearable_draft.customers(id),
 revision integer NOT NULL,
 kind text NOT NULL,
 actor text NOT NULL,
 fields text[] NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(customer_id,revision)
);

-- Only the current sandbox envelope is available to the checkout process.
CREATE TABLE IF NOT EXISTS wearable_draft.gateway_runtime (
 provider text PRIMARY KEY CHECK(provider IN ('stripe','paypal')),
 revision integer NOT NULL,
 envelope bytea NOT NULL,
 ready boolean NOT NULL
);
CREATE TABLE IF NOT EXISTS wearable_draft.gateway_revisions (
 revision integer PRIMARY KEY,
 configuration jsonb NOT NULL,
 actor text NOT NULL,
 action text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS wearable_draft.manual_method_versions (
 revision integer PRIMARY KEY,
 methods jsonb NOT NULL,
 actor text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS wearable_draft.manual_choices (
 order_id text PRIMARY KEY,
 customer_id text NOT NULL,
 order_number bigint NOT NULL,
 method text NOT NULL CHECK(method IN ('bank','cod','check')),
 revision integer NOT NULL REFERENCES wearable_draft.manual_method_versions(revision),
 created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS wearable_draft.payment_operations_log (
 id bigserial PRIMARY KEY,
 payment_id uuid,
 action text NOT NULL CHECK(action IN ('status','export')),
 outcome text NOT NULL CHECK(outcome IN ('requested','completed','failed')),
 actor text NOT NULL,
 record_count integer,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS payment_log_lookup ON wearable_draft.payment_operations_log(payment_id,id);
