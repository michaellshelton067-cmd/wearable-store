-- Install as the local catalog owner. Grant the separate reader access to these views only.
CREATE OR REPLACE VIEW wearable_draft.storefront_releases WITH (security_barrier=true) AS
SELECT r.id,r.activated_at,
  jsonb_build_object(
    'id',r.id,'revision',r.revision,'pages',r.snapshot->'pages','routes',r.snapshot->'routes',
    'links',r.snapshot->'links','discovery',r.snapshot->'discovery',
    'fields',jsonb_build_object(
      'variants',r.snapshot#>'{fields,variants}','gallery',r.snapshot#>'{fields,gallery}',
      'category',r.snapshot#>'{fields,category}','categoryIntro',r.snapshot#>'{fields,categoryIntro}',
      'collections',r.snapshot#>'{fields,collections}','collectionIntro',r.snapshot#>'{fields,collectionIntro}'
    )
  ) AS snapshot
FROM wearable_draft.product_release r JOIN wearable_draft.product_proposal p USING(id)
WHERE r.state='active' AND p.status<>'archived';

CREATE OR REPLACE VIEW wearable_draft.storefront_withdrawals WITH (security_barrier=true) AS
SELECT DISTINCT page->>'path' AS path
FROM wearable_draft.product_release r
CROSS JOIN LATERAL jsonb_array_elements(r.snapshot->'pages') AS page
WHERE r.state='withdrawn';

REVOKE ALL ON wearable_draft.storefront_releases,wearable_draft.storefront_withdrawals FROM PUBLIC;
