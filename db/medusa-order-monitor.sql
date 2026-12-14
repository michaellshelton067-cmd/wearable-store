CREATE OR REPLACE VIEW wearable_monitor.orders_summary AS
SELECT
 (SELECT count(*)::int FROM public."order" WHERE deleted_at IS NULL AND NOT is_draft_order) AS orders,
 (SELECT count(*)::int FROM public."order" WHERE deleted_at IS NULL AND NOT is_draft_order AND status::text='pending') AS pending,
 (SELECT count(*)::int FROM public."order" WHERE deleted_at IS NULL AND NOT is_draft_order AND status::text='canceled') AS canceled,
 (SELECT count(*)::int FROM public.fulfillment WHERE deleted_at IS NULL AND canceled_at IS NULL) AS fulfillments,
 (SELECT count(*)::int FROM public.fulfillment WHERE deleted_at IS NULL AND canceled_at IS NULL AND shipped_at IS NOT NULL) AS shipped,
 (SELECT count(*)::int FROM public.fulfillment WHERE deleted_at IS NULL AND canceled_at IS NULL AND delivered_at IS NOT NULL) AS delivered,
 (SELECT count(*)::int FROM public.inventory_item WHERE deleted_at IS NULL) AS inventory_items,
 (SELECT count(*)::int FROM public.inventory_level WHERE deleted_at IS NULL) AS inventory_levels;
CREATE OR REPLACE VIEW wearable_monitor.recent_orders AS
SELECT o.display_id AS order_number,o.status::text AS status,o.created_at,
 count(DISTINCT f.id) FILTER(WHERE f.canceled_at IS NULL)::int AS fulfillments,
 count(DISTINCT f.id) FILTER(WHERE f.canceled_at IS NULL AND f.shipped_at IS NOT NULL)::int AS shipped,
 count(DISTINCT f.id) FILTER(WHERE f.canceled_at IS NULL AND f.delivered_at IS NOT NULL)::int AS delivered
FROM public."order" o
LEFT JOIN public.order_fulfillment l ON l.order_id=o.id AND l.deleted_at IS NULL
LEFT JOIN public.fulfillment f ON f.id=l.fulfillment_id AND f.deleted_at IS NULL
WHERE o.deleted_at IS NULL AND NOT o.is_draft_order
GROUP BY o.id,o.display_id,o.status,o.created_at
ORDER BY o.created_at DESC,o.id DESC LIMIT 50;
GRANT SELECT ON wearable_monitor.orders_summary,wearable_monitor.recent_orders TO medusa_monitor;
