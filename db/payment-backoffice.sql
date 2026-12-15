CREATE TABLE IF NOT EXISTS wearable_draft.payment_staff_events (
 id bigserial PRIMARY KEY, actor text NOT NULL, action text NOT NULL,
 target text, result text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE OR REPLACE FUNCTION wearable_draft.protect_payment_history() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Append only'; END $$;
DO $$ BEGIN
 IF NOT EXISTS (SELECT FROM pg_trigger WHERE tgrelid='wearable_draft.payment_staff_events'::regclass AND tgname='immutable_staff_events') THEN
  CREATE TRIGGER immutable_staff_events BEFORE UPDATE OR DELETE OR TRUNCATE ON wearable_draft.payment_staff_events
  FOR EACH STATEMENT EXECUTE FUNCTION wearable_draft.protect_payment_history();
 END IF;
END $$;
CREATE TABLE IF NOT EXISTS wearable_draft.payment_disputes (
 id uuid PRIMARY KEY, payment_id uuid NOT NULL, provider text NOT NULL, reference text NOT NULL,
 amount integer NOT NULL CHECK(amount>0), currency text NOT NULL, reason text NOT NULL,
 state text NOT NULL CHECK(state IN ('response','review','won','lost','closed')),
 deadline timestamptz, receipt text, submission text CHECK(submission IN ('prepared','sending','confirmed')),
 started_at timestamptz, revision integer NOT NULL DEFAULT 1, checked_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(provider,reference)
);

CREATE TABLE IF NOT EXISTS wearable_draft.provider_payouts (
 id uuid PRIMARY KEY, provider text NOT NULL, reference text NOT NULL, currency text NOT NULL,
 paid_on date NOT NULL, amount bigint NOT NULL, origin text NOT NULL, fingerprint text NOT NULL,
 actor text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(provider,reference)
);
CREATE TABLE IF NOT EXISTS wearable_draft.provider_entries (
 payout_id uuid NOT NULL REFERENCES wearable_draft.provider_payouts(id),
 entry text NOT NULL, source text NOT NULL, gross bigint NOT NULL, fee bigint NOT NULL, net bigint NOT NULL,
 PRIMARY KEY(payout_id,entry), CHECK(gross-fee=net)
);
CREATE INDEX IF NOT EXISTS provider_entry_source ON wearable_draft.provider_entries(source);

CREATE TABLE IF NOT EXISTS wearable_draft.payment_checks (
 id bigserial PRIMARY KEY, provider text NOT NULL, revision integer NOT NULL,
 outcome text NOT NULL, latency_ms integer NOT NULL, checked_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS payment_check_lookup ON wearable_draft.payment_checks(provider,revision,checked_at DESC);

CREATE TABLE IF NOT EXISTS wearable_draft.payment_acknowledgements (
 actor text NOT NULL, notice text NOT NULL, acknowledged_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(actor,notice)
);
