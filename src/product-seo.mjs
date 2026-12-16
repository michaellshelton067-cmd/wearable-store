import {shards} from './product-readiness.mjs';
export async function seoWorkspace(pool,actor){
  const {rows}=await pool.query(`SELECT p.product_id AS id,coalesce(d.revision,0) revision,coalesce(d.status,'draft') status,
    coalesce(d.fields->>'name',p.legacy_key) name,d.fields->>'category' category,
    d.fields->>'topic' topic,d.fields->>'secondary' secondary,d.fields->>'title' title,
    d.fields->>'meta' description,d.fields->>'indexing' indexing,d.fields->>'canonical' canonical,
    i.checked_at AS inspected_at,i.results AS inspection,
    c.checked_at,c.checks,r.activated_at,r.snapshot->'discovery'->'pages' pages,
    (SELECT jsonb_agg(jsonb_build_object('path',o.path,'locale',o.locale,'current',o.current))
       FROM wearable_draft.product_route o WHERE o.product_id=p.product_id) routes,
    (SELECT jsonb_agg(jsonb_build_object('locale',e.locale,'field',e.field,'actor',e.actor))
       FROM wearable_draft.editorial_exception e WHERE e.id=d.id AND e.revision=d.revision) acknowledgements
    FROM wearable_draft.product_identity p
    LEFT JOIN wearable_draft.product_proposal d ON p.product_id=d.id
    LEFT JOIN wearable_draft.product_checks c ON c.id=p.product_id AND c.revision=coalesce(d.revision,0)
    LEFT JOIN wearable_draft.product_release r ON r.id=d.id AND r.state='active'
    LEFT JOIN wearable_draft.product_inspection i ON i.id=r.id AND i.revision=r.revision
    WHERE $1::text[] IS NULL OR p.product_id=ANY($1) ORDER BY p.product_id`,[actor.scope]);
  const entries=[],categories=new Map(),topics=new Map();
  const health={unchecked:0,blockers:0,warnings:0,redirects:0,withdrawn:0};
  for(const row of rows){
    for(const term of [row.topic,...(row.secondary||'').split(',')]){
      const key=term?.normalize('NFKC').trim().toLowerCase();
      if(!key||row.status==='archived')continue;
      if(!topics.has(key))topics.set(key,new Set());
      topics.get(key).add(row.id);
    }
    if(!row.checked_at)health.unchecked++;
    if(row.status==='archived')health.withdrawn+=row.routes?.length||0;
    else health.redirects+=row.routes?.filter(r=>!r.current).length||0;
    if(row.category)categories.set(row.category,1+(categories.get(row.category)||0));
    for(const page of row.pages||[])if(page.intended.index&&page.canonical)
      entries.push({loc:page.canonical,lastmod:row.activated_at});
    row.issues=(row.checks||[]).flatMap(c=>c.issues.map(i=>({...i,locale:c.locale})));
    health.blockers+=row.issues.filter(i=>i.severity==='blocker').length;
    health.warnings+=row.issues.filter(i=>i.severity==='warning').length;
    delete row.checks;
  }
  const failures=actor.can('seo')?(await pool.query(`SELECT nullif(f.route,'') AS path,r.product_id AS id,f.status,f.hits,f.last_seen
    FROM wearable_draft.product_route_failure f LEFT JOIN wearable_draft.product_route r ON r.path=f.route
    WHERE $1::text[] IS NULL OR r.product_id=ANY($1) ORDER BY f.last_seen DESC LIMIT 100`,[actor.scope])).rows:[];
  return {rows,health,failures,topics:[...topics].map(([topic,ids])=>({topic,ids:[...ids]})),categories:[...categories],sitemap:shards(entries),robots:'User-agent: *\nDisallow: /',observed:null};
}
