const split=value=>String(value||'').split(',').map(s=>s.trim()).filter(Boolean);
export function linkGraph(products,locale='en'){
  const pages=new Map(products.map(p=>[p.id,p]));
  const related=p=>split(p.fields.translations?.[locale]?.content.related||p.fields.related);
  const queue=[],depth=new Map();
  for(const p of products){
    if(!p.fields.category&&!split(p.fields.collections).length)continue;
    queue.push(p.id);depth.set(p.id,2);
  }
  for(const id of queue)for(const child of related(pages.get(id))){
    if(!pages.has(child)||depth.has(child))continue;
    depth.set(child,depth.get(id)+1);
    queue.push(child);
  }
  function cycle(id){
    const pending=[...related(pages.get(id))],seen=new Set();
    while(pending.length){
      const next=pending.pop();
      if(next===id)return true;
      if(seen.has(next)||!pages.has(next))continue;
      seen.add(next);pending.push(...related(pages.get(next)));
    }
    return false;
  }
  return id=>{
    const p=pages.get(id);
    if(!p)return null;
    const links=related(p);
    const view=q=>({id:q.id,name:q.fields.name||q.id,path:q.path});
    const context=products.filter(q=>q.id!==id&&q.path&&
      (q.fields.category&&q.fields.category===p.fields.category||
        split(q.fields.collections).some(name=>split(p.fields.collections).includes(name))));
    return {resources:context.flatMap(q=>(q.fields.resources||[]).map(label=>({...view(q),name:label+' / '+q.fields.name}))).slice(0,10),
      depth:depth.get(id)??null,orphan:!depth.has(id),cycle:cycle(id),
      broken:links.filter(k=>!pages.get(k)?.path),
      related:links.map(k=>pages.get(k)).filter(q=>q?.path).map(view),
      suggested:products.filter(q=>q.id!==id&&q.path&&!links.includes(q.id)&&
        (q.fields.category&&q.fields.category===p.fields.category||
          split(q.fields.collections).some(name=>split(p.fields.collections).includes(name)))).slice(0,5).map(view)};
  };
}

export function facetPage(url,curated){
  if(typeof url!=='string'||url.length>400||!url.startsWith('/collection?'))return null;
  const query=new URL(url,'https://store.internal').searchParams;
  const keys=[...query.keys()];
  if(keys.length>3||new Set(keys).size!==keys.length||keys.some(k=>!['category','collection','page'].includes(k)))return null;
  const page=query.get('page')??'1';
  if(!/^[1-9]\d?$/.test(page))return null;
  const match=curated.find(entry=>entry.category===query.get('category')&&entry.collection===query.get('collection')&&
    entry.description?.trim()&&entry.available>0&&entry.pages>=Number(page));
  return match?{...match,page:Number(page)}:null;
}

export async function productLinks(c,row,actor,locale='en'){
  const {rows}=await c.query(`SELECT d.id,r.path,jsonb_build_object('name',d.fields->>'name',
    'resources',coalesce((SELECT jsonb_agg(section->>'label') FROM wearable_draft.product_release active
      CROSS JOIN LATERAL jsonb_array_elements(active.snapshot->'pages') page
      CROSS JOIN LATERAL jsonb_array_elements(page->'sections') section
      WHERE active.id=d.id AND active.state='active' AND page->>'path'=r.path
      AND section->>'label' IN ('Sizing','Compatibility','Comparison')), '[]'::jsonb),
    'category',d.fields->>'category','collections',d.fields->>'collections',
    'related',d.fields->'translations'->$1->'content'->>'related') fields
    FROM wearable_draft.product_proposal d LEFT JOIN wearable_draft.product_route r
    ON d.id=r.product_id AND r.locale=$1 AND r.current WHERE d.status<>'archived'
    AND ($2::text[] IS NULL OR d.id=ANY($2))`,[locale,actor.scope]);
  return linkGraph(rows,locale)(row.id);
}
