-- Apply only after the normal Medusa migration and seeding succeed.
-- Run as medusa_app; grant the monitoring role only schema USAGE and view SELECT.
CREATE SCHEMA IF NOT EXISTS wearable_monitor;
CREATE OR REPLACE VIEW wearable_monitor.summary AS
WITH expected(handle,sku) AS (VALUES
  ('draft-or5-deep-rose','OR5-DEEP-ROSE-6'),
  ('draft-or5-deep-rose','OR5-DEEP-ROSE-7'),
  ('draft-or5-deep-rose','OR5-DEEP-ROSE-8'),
  ('draft-or5-deep-rose','OR5-DEEP-ROSE-9'),
  ('draft-or5-deep-rose','OR5-DEEP-ROSE-10'),
  ('draft-or5-deep-rose','OR5-DEEP-ROSE-11'),
  ('draft-or5-deep-rose','OR5-DEEP-ROSE-12'),
  ('draft-or5-deep-rose','OR5-DEEP-ROSE-13'),
  ('draft-or5-gold','OR5-GOLD-6'),
  ('draft-or5-gold','OR5-GOLD-7'),
  ('draft-or5-gold','OR5-GOLD-8'),
  ('draft-or5-gold','OR5-GOLD-9'),
  ('draft-or5-gold','OR5-GOLD-10'),
  ('draft-or5-gold','OR5-GOLD-11'),
  ('draft-or5-gold','OR5-GOLD-12'),
  ('draft-or5-gold','OR5-GOLD-13'),
  ('draft-or5-stealth','OR5-STEALTH-6'),
  ('draft-or5-stealth','OR5-STEALTH-7'),
  ('draft-or5-stealth','OR5-STEALTH-8'),
  ('draft-or5-stealth','OR5-STEALTH-9'),
  ('draft-or5-stealth','OR5-STEALTH-10'),
  ('draft-or5-stealth','OR5-STEALTH-11'),
  ('draft-or5-stealth','OR5-STEALTH-12'),
  ('draft-or5-stealth','OR5-STEALTH-13'),
  ('draft-or5-brushed-silver','OR5-BRUSHED-SILVER-6'),
  ('draft-or5-brushed-silver','OR5-BRUSHED-SILVER-7'),
  ('draft-or5-brushed-silver','OR5-BRUSHED-SILVER-8'),
  ('draft-or5-brushed-silver','OR5-BRUSHED-SILVER-9'),
  ('draft-or5-brushed-silver','OR5-BRUSHED-SILVER-10'),
  ('draft-or5-brushed-silver','OR5-BRUSHED-SILVER-11'),
  ('draft-or5-brushed-silver','OR5-BRUSHED-SILVER-12'),
  ('draft-or5-brushed-silver','OR5-BRUSHED-SILVER-13'),
  ('draft-or5-silver','OR5-SILVER-6'),
  ('draft-or5-silver','OR5-SILVER-7'),
  ('draft-or5-silver','OR5-SILVER-8'),
  ('draft-or5-silver','OR5-SILVER-9'),
  ('draft-or5-silver','OR5-SILVER-10'),
  ('draft-or5-silver','OR5-SILVER-11'),
  ('draft-or5-silver','OR5-SILVER-12'),
  ('draft-or5-silver','OR5-SILVER-13'),
  ('draft-or5-black','OR5-BLACK-6'),
  ('draft-or5-black','OR5-BLACK-7'),
  ('draft-or5-black','OR5-BLACK-8'),
  ('draft-or5-black','OR5-BLACK-9'),
  ('draft-or5-black','OR5-BLACK-10'),
  ('draft-or5-black','OR5-BLACK-11'),
  ('draft-or5-black','OR5-BLACK-12'),
  ('draft-or5-black','OR5-BLACK-13')
), actual AS (
 SELECT p.id AS product_id,p.handle,v.sku,p.status
 FROM public.product p JOIN public.product_variant v ON p.id=v.product_id
 WHERE p.deleted_at IS NULL AND v.deleted_at IS NULL
), matched AS (
 SELECT a.* FROM actual a JOIN expected e ON a.handle=e.handle AND a.sku=e.sku WHERE a.status='draft'
)
SELECT (SELECT count(*)::int FROM public.mikro_orm_migrations) AS migrations,
 (SELECT count(DISTINCT sku)::int FROM matched) AS matched_variants,
 (SELECT count(*)::int FROM matched) AS matched_rows,
 (SELECT count(DISTINCT product_id)::int FROM matched) AS matched_products,
 (SELECT count(*)::int FROM expected e WHERE NOT EXISTS (SELECT 1 FROM matched m WHERE m.handle=e.handle AND m.sku=e.sku)) AS missing_variants,
 (SELECT count(*)::int FROM actual a WHERE NOT EXISTS (SELECT 1 FROM expected e WHERE a.handle=e.handle AND a.sku=e.sku) OR a.status<>'draft') AS unexpected_variants,
 (SELECT count(*)::int FROM public.product WHERE deleted_at IS NULL AND status<>'draft') AS non_draft_products,
 (SELECT count(*)::int FROM public.product WHERE deleted_at IS NULL) AS total_products;
