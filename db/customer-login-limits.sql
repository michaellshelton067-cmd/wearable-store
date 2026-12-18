CREATE TABLE IF NOT EXISTS customer_login_limits (
 bucket_key text PRIMARY KEY,
 window_start timestamptz NOT NULL,
 attempts integer NOT NULL CHECK(attempts > 0)
);
