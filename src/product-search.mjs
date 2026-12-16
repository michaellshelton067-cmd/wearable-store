import {reportMapping} from './product-integrations.mjs';
import {findProduct} from './catalog-intelligence.mjs';
// Only proposal and legacy reference data. Stock requires a separate native read.
export async function searchProducts(pool,actor,params) {
  const get=key=>(params.get(key)||'').trim().slice(0,160);
  const page=Math.min(10000,Math.max(1,parseInt(get('page'),10)||1));
  const limit=25;
  const {rows}=await pool.query(`
    WITH summary AS (
      SELECT p.product_id id,p.legacy_key,coalesce(d.status,'draft') status,
        coalesce(d.revision,0) revision,coalesce(d.fields->>'name',min(v.finish),p.legacy_key) name,
        d.fields->>'collections' collections,d.fields->>'brand' brand,d.fields->>'vendor' vendor,d.fields->>'category' category,
        count(i.variant_id)::int variants,
        min(coalesce(v.retail_price_cents,v.reference_price_cents)) low,
        max(coalesce(v.retail_price_cents,v.reference_price_cents)) high,
        bool_or(coalesce(k.gtin,v.gtin) IS NULL) missing_identifier,
        bool_or(strpos(lower(i.sku),lower($2))>0 OR strpos(v.gtin,$2)>0 OR strpos(lower(k.proposed_sku),lower($2))>0 OR strpos(k.gtin,$2)>0) variant_hit,
        array_remove(ARRAY[
          CASE WHEN coalesce(d.fields->>'topic','')='' THEN 'Missing topic' END,
          CASE WHEN coalesce(d.fields->>'description','')='' THEN 'Missing description' END,
          CASE WHEN coalesce(d.fields->>'intent','')='' THEN 'Missing intent' END
        ],NULL) issues,
        d.updated_at,checks.summary AS readiness,
        jsonb_path_exists(d.fields,'$.gallery[*] ? (@.role == "primary")') AS has_cover,
        CASE WHEN checks.checked_at>now()-interval '5 minutes' THEN coalesce(checks.summary->>'stock','unknown') ELSE 'unknown' END stock
      FROM wearable_draft.product_identity p
      LEFT JOIN wearable_draft.product_proposal d ON d.id=p.product_id
      LEFT JOIN wearable_draft.product_checks checks ON checks.id=p.product_id AND checks.revision=coalesce(d.revision,0)
      LEFT JOIN wearable_draft.variant_identity i ON i.product_id=p.product_id
      LEFT JOIN wearable_draft.variant_proposal_key k ON k.variant_id=i.variant_id
      LEFT JOIN wearable_draft.variants v ON v.sku=i.sku
      WHERE ($1::text[] IS NULL OR p.product_id=ANY($1))
      GROUP BY p.product_id,d.id,checks.id,checks.revision
    )
    SELECT *,count(*) OVER()::int total FROM summary
    WHERE ($2='' OR variant_hit OR strpos(lower(concat_ws(' ',name,id,vendor)),lower($2))>0)
      AND ($3='' OR status=$3) AND ($4='' OR category=$4)
      AND ($5='' OR stock=$5) AND ($6='' OR ($6='identifier' AND missing_identifier)
        OR ($6='metadata' AND cardinality(issues)>0))
      AND ($7::integer IS NULL OR coalesce((readiness->>'high')::int,high) >= $7)
      AND ($8::integer IS NULL OR coalesce((readiness->>'low')::int,low) <= $8)
      AND ($11='' OR $11=ANY(regexp_split_to_array(collections,'\\s*,\\s*')))
      AND ($12='' OR brand=$12)
      AND ($13='' OR ($13='ready' AND readiness->>'ready'='true') OR ($13='blocked' AND readiness->>'ready'='false')
        OR ($13='unchecked' AND readiness IS NULL) OR ($13='orphan' AND readiness->>'orphan'='true')
        OR ($13='schema' AND readiness->>'schema'='false') OR ($13='stale' AND updated_at<now()-interval '90 days'))
      AND ($14='' OR EXISTS(SELECT 1 FROM wearable_draft.product_search_observation o
        WHERE o.id=summary.id AND o.mapping=$15 AND o.checked_at>now()-interval '7 days'
        AND (($14='loss' AND (o.search#>>'{comparison,clickChange}')::numeric<0)
          OR ($14='ctr' AND (o.search#>>'{current,impressions}')::numeric >= $16
            AND (o.search#>>'{current,ctr}')::numeric*100 < $17)
          OR ($14='observed' AND o.indexing IS NOT NULL))))
    ORDER BY lower(name),id LIMIT $9 OFFSET $10`,
    [actor.scope,get('q'),get('status'),get('category'),get('stock'),get('missing'),
      get('min')||null,get('max')||null,limit,(page-1)*limit,get('collection'),get('brand'),get('seo'),get('performance'),
      actor.can?.('seo')?reportMapping():null,
      /^\d{1,10}$/.test(get('impressions'))?Number(get('impressions')):null,
      /^(?:100|\d{1,2}(?:\.\d{1,4})?)$/.test(get('ctr'))?Number(get('ctr')):null]);
  for(const row of rows){
    row.swatch=findProduct(row.legacy_key)?.color??null;
    row.low=row.readiness?.low??row.low;
    row.high=row.readiness?.high??row.high;
  }
  return {page,limit,total:rows[0]?.total??0,rows};
}
